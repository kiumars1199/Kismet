// T-adm1: campaign links on the server (service-role client passed in). Scans count only for live links; a sign-up is
// attributed once per user (first touch), to the link whose cookie the browser carried, even if the link was archived
// after the scan; unknown slugs are ignored.
import { describe, expect, it } from "vitest";
import { archiveLink, attributeSignup, createLink, listLinks, recordScan } from "./server";

type Row = Record<string, unknown>;

/** The supabase-js calls lib/campaigns/server.ts makes, over in-memory tables, with Postgres' unique checks. */
function fakeDb(tables: Record<string, Row[]> = {}) {
  const unique: Record<string, string[]> = { campaign_links: ["slug"], campaign_signups: ["user_id"] };
  let seq = 1;
  const rpcCalls: [string, unknown][] = [];
  const from = (t: string) => {
    const rows = (tables[t] ??= []);
    const where: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "upsert" | "update" = "select";
    let body: Row = {};
    let ignore = false;
    let one = false;
    const run = () => {
      if (op === "insert" || op === "upsert") {
        const clash = (unique[t] ?? []).some((k) => rows.some((r) => r[k] === body[k]));
        if (clash) return op === "upsert" && ignore ? { data: [], error: null } : { data: null, error: { code: "23505", message: "duplicate key" } };
        const row = { id: `id-${seq++}`, created_at: new Date().toISOString(), archived_at: null, ...body };
        rows.push(row);
        return { data: one ? row : [row], error: null };
      }
      const hit = rows.filter((r) => where.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, body));
      if (one) return { data: hit[0] ?? null, error: null };
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k: string, v: unknown) => (where.push((r) => r[k] === v), q),
      is: (k: string, v: null) => (where.push((r) => (r[k] ?? null) === v), q),
      maybeSingle: () => ((one = true), q), single: () => ((one = true), q),
      insert: (r: Row) => ((op = "insert"), (body = r), q),
      update: (r: Row) => ((op = "update"), (body = r), q),
      upsert: (r: Row, o?: { ignoreDuplicates?: boolean }) => ((op = "upsert"), (body = r), (ignore = !!o?.ignoreDuplicates), q),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  const rpc = async (fn: string, args: unknown) => { rpcCalls.push([fn, args]); return { data: [{ slug: "purdue" }], error: null }; };
  return { db: { from, rpc } as never, tables, rpcCalls };
}

const link = (slug: string, archived = false): Row => ({ id: `L-${slug}`, slug, name: slug, created_at: "2026-11-30T00:00:00Z", archived_at: archived ? "2026-11-30T12:00:00Z" : null });

describe("recordScan", () => {
  it("counts a scan for a live link", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("purdue")] });
    expect(await recordScan(db, "purdue")).toBe(true);
    expect(tables.campaign_scans).toEqual([expect.objectContaining({ link_id: "L-purdue" })]);
  });
  it("an archived, unknown or malformed slug records nothing", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("old", true)] });
    for (const s of ["old", "nope", "../x", ""]) expect(await recordScan(db, s), s).toBe(false);
    expect(tables.campaign_scans ?? []).toEqual([]);
  });
  it("stores nothing about the visitor: just the link and the time", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("purdue")] });
    await recordScan(db, "purdue");
    expect(Object.keys(tables.campaign_scans![0]!).sort()).toEqual(["archived_at", "created_at", "id", "link_id"].sort());
  });
});

describe("attributeSignup", () => {
  it("attributes a new user to the link, once (first touch)", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("purdue"), link("marc")] });
    expect(await attributeSignup(db, "u1", "purdue")).toBe("attributed");
    expect(await attributeSignup(db, "u1", "marc")).toBe("already");
    expect(await attributeSignup(db, "u1", "purdue")).toBe("already");
    expect(tables.campaign_signups).toEqual([expect.objectContaining({ user_id: "u1", link_id: "L-purdue" })]);
  });
  it("still counts when the link was archived after the scan", async () => {
    const { db } = fakeDb({ campaign_links: [link("old", true)] });
    expect(await attributeSignup(db, "u2", "old")).toBe("attributed");
  });
  it("ignores an unknown or malformed slug", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("purdue")] });
    expect(await attributeSignup(db, "u3", "nope")).toBe("unknown");
    expect(await attributeSignup(db, "u3", "NOT VALID")).toBe("unknown");
    expect(tables.campaign_signups ?? []).toEqual([]);
  });
});

describe("createLink / archiveLink / listLinks", () => {
  it("creates a link and refuses a slug that's taken (archived ones too: slugs are never reused)", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("old", true)] });
    const made = await createLink(db, { name: "Purdue dorms", slug: "purdue", by: "admin-1" });
    expect(made).toEqual({ ok: true, link: expect.objectContaining({ slug: "purdue", name: "Purdue dorms", created_by: "admin-1" }) });
    expect(await createLink(db, { name: "Again", slug: "purdue", by: "admin-1" })).toEqual({ ok: false, error: "taken" });
    expect(await createLink(db, { name: "Old", slug: "old", by: "admin-1" })).toEqual({ ok: false, error: "taken" });
    expect(tables.campaign_links).toHaveLength(2);
  });
  it("archives a live link once", async () => {
    const { db, tables } = fakeDb({ campaign_links: [link("purdue")] });
    const done = await archiveLink(db, "L-purdue");
    expect(done?.slug).toBe("purdue");
    expect(tables.campaign_links![0]!.archived_at).toEqual(expect.any(String));
    expect(await archiveLink(db, "L-purdue")).toBeNull();   // already archived
    expect(await archiveLink(db, "L-nope")).toBeNull();
  });
  it("asks the database for the counts since the start of the admin's day", async () => {
    const { db, rpcCalls } = fakeDb();
    expect(await listLinks(db, "2026-11-30T05:00:00.000Z")).toEqual([{ slug: "purdue" }]);
    expect(rpcCalls).toEqual([["admin_campaign_links", { p_today: "2026-11-30T05:00:00.000Z" }]]);
  });
});
