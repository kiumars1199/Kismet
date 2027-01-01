// One payment page per account (Jan 1): a page left open stayed payable for a day. Pro opened and left, Premium bought in another tab,
// then the Pro page paid too, and the account held two subscriptions. Opening a payment page closes the account's other unpaid ones.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { clientRef, closeOtherCheckouts } from "@/lib/billing/stripe";

const SECRET = "whsec_test";
const ME = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
type S = { id: string; client_reference_id: string | null; created?: number };

function fake(sessions: S[], opts: { listFails?: boolean; listHangs?: boolean; expireFails?: string; kept?: string | Error } = {}) {
  const expired: string[] = [];
  const asked: unknown[] = [], options: unknown[] = [], read: string[] = [];
  const stripe = { checkout: { sessions: {
    list: (params: unknown, o: unknown) => { asked.push(params); options.push(o); return { autoPagingToArray: async () => {
      if (opts.listHangs) await new Promise(() => {});
      if (opts.listFails) throw new Error("down");
      return sessions;
    } }; },
    retrieve: async (id: string, _p: unknown, o: unknown) => { read.push(id); options.push(o); if (opts.kept instanceof Error) throw opts.kept; return { id, status: opts.kept ?? "open" }; },
    expire: async (id: string, _p: unknown, o: unknown) => { options.push(o); if (id === opts.expireFails) throw new Error("already paid"); expired.push(id); return { id }; },
  } } };
  return { stripe: stripe as never, expired, asked, options, read };
}
const KEEP = { id: "cs_keep", created: 1_000 };

describe("closeOtherCheckouts", () => {
  const mine = (id: string, created = 900): S => ({ id, created, client_reference_id: clientRef(ME, Date.now(), SECRET) });
  it("closes this account's other open pages and keeps the one just handed out", async () => {
    const f = fake([mine("cs_old1"), mine("cs_keep", 1_000), mine("cs_old2")]);
    expect(await closeOtherCheckouts(f.stripe, { userId: ME }, KEEP, SECRET)).toEqual({ closed: 2, keep: "open" });
    expect(f.expired).toEqual(["cs_old1", "cs_old2"]);
    expect(f.read, "on the open list: no need to ask for it").toEqual([]);
  });
  it("never touches another account's page, an unsigned one or one with an edited reference", async () => {
    const edited = clientRef(OTHER, Date.now(), SECRET)!.replace(OTHER, ME);
    const f = fake([{ id: "cs_theirs", client_reference_id: clientRef(OTHER, Date.now(), SECRET) }, { id: "cs_none", client_reference_id: null },
      { id: "cs_raw", client_reference_id: ME }, { id: "cs_edited", client_reference_id: edited }, mine("cs_keep", 1_000)]);
    expect(await closeOtherCheckouts(f.stripe, { userId: ME }, KEEP, SECRET)).toEqual({ closed: 0, keep: "open" });
    expect(f.expired).toEqual([]);
  });
  it("two tabs at once: a page newer than the one to keep is left alone, one made the same second is closed", async () => {
    const f = fake([mine("cs_newer", 1_001), mine("cs_same", 1_000), mine("cs_older", 999), mine("cs_keep", 1_000)]);
    expect((await closeOtherCheckouts(f.stripe, { userId: ME }, KEEP, SECRET)).closed).toBe(2);
    expect(f.expired).toEqual(["cs_same", "cs_older"]);
  });
  it("asks Stripe for the customer's open pages when there is a customer, else for the last day's open pages", async () => {
    const a = fake([]); await closeOtherCheckouts(a.stripe, { userId: ME, customer: "cus_1" }, KEEP, SECRET);
    expect(a.asked[0]).toEqual({ status: "open", limit: 100, customer: "cus_1" });
    const b = fake([]); await closeOtherCheckouts(b.stripe, { userId: ME, customer: null }, KEEP, SECRET);
    const q = b.asked[0] as { status: string; created: { gte: number }; customer?: string };
    expect(q.status).toBe("open");
    expect(q.customer).toBeUndefined();
    expect(Math.abs(q.created.gte - (Math.floor(Date.now() / 1000) - 86_400))).toBeLessThan(5);
  });
  it("a failure never stops the checkout: the list failing closes nothing, one page failing still closes the rest", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {}), warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await closeOtherCheckouts(fake([mine("cs_a")], { listFails: true }).stripe, { userId: ME }, KEEP, SECRET)).toEqual({ closed: 0, keep: "open" });
    const f = fake([mine("cs_a"), mine("cs_b"), mine("cs_keep", 1_000)], { expireFails: "cs_a" });
    expect((await closeOtherCheckouts(f.stripe, { userId: ME }, KEEP, SECRET)).closed).toBe(1);
    expect(f.expired).toEqual(["cs_b"]);
    err.mockRestore(); warn.mockRestore();
  });
  it("Stripe being slow never holds the payment page up: every call is short and unretried, and the whole step gives up", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fake([mine("cs_a"), mine("cs_keep", 1_000)], { kept: "open" });
    await closeOtherCheckouts(f.stripe, { userId: ME }, { id: "cs_gone" }, SECRET);
    expect(f.options.length).toBe(4);   // list, retrieve, two expires
    for (const o of f.options) expect(o).toEqual({ timeout: 4_000, maxNetworkRetries: 0 });
    const t0 = Date.now();
    expect(await closeOtherCheckouts(fake([mine("cs_a")], { listHangs: true }).stripe, { userId: ME }, KEEP, SECRET, 300, 50)).toEqual({ closed: 0, keep: "open" });
    expect(Date.now() - t0).toBeLessThan(1_000);
    err.mockRestore();
  });
  it("the page to keep is not on Stripe's open list: Stripe is asked for it, and says closed, paid or open", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // a repeated request answered with a page that was closed since
    const closed = fake([mine("cs_other")], { kept: "expired" });
    expect((await closeOtherCheckouts(closed.stripe, { userId: ME }, KEEP, SECRET)).keep).toBe("expired");
    expect(closed.read).toEqual(["cs_keep"]);
    // paid, and the webhook has not landed: never read as closed (that made a second payable page)
    expect((await closeOtherCheckouts(fake([], { kept: "complete" }).stripe, { userId: ME }, KEEP, SECRET)).keep).toBe("complete");
    // the list had not caught up with a page made a moment ago, or was cut short
    expect((await closeOtherCheckouts(fake([mine("cs_x")], { kept: "open" }).stripe, { userId: ME }, KEEP, SECRET)).keep).toBe("open");
    // Stripe could not say: the checkout goes on
    expect((await closeOtherCheckouts(fake([], { kept: new Error("down") }).stripe, { userId: ME }, KEEP, SECRET)).keep).toBe("open");
    warn.mockRestore();
  });
});

describe("the checkout route", () => {
  const src = readFileSync(path.resolve(__dirname, "../app/api/stripe/checkout/route.ts"), "utf8");
  it("closes the others only after the new page exists, replaces a closed page and refuses a paid one", () => {
    const made = src.indexOf("await create(idempotencyKey)"), closed = src.indexOf("await closeOtherCheckouts("), sent = src.indexOf("Response.json({ url: session.url })");
    const paid = src.indexOf('if (kept === "complete") return Response.json({ error: ALREADY_PAYING');
    expect(made).toBeGreaterThan(-1);
    expect(closed).toBeGreaterThan(made);
    expect(paid).toBeGreaterThan(closed);
    expect(sent).toBeGreaterThan(paid);
    expect(src).toContain('kept === "expired" && i < 4');
    expect(src).toContain("`${idempotencyKey}-after-${session.id}`");   // two tabs replacing the same closed page get one page between them
  });
});
