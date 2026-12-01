// T-adm1: /admin/share, /admin/share/qr and /api/admin/campaigns use the one admin guard. Anyone who isn't an admin
// gets a 404 on every method and page; an admin's create/archive go through origin check, zod and the audit log first.
import { afterEach, describe, expect, it, vi } from "vitest";

// next/font only works inside the Next compiler; the share layout's Inter Tight is just a class name here.
vi.mock("next/font/google", () => ({ Inter_Tight: () => ({ variable: "font-inter-tight", className: "inter-tight" }) }));

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
const owner = { id: "00000000-0000-4000-8000-000000000001", email: "owner@example.com", verified: true };
const free = { id: "u2", email: "free@example.com", verified: true };
const unverifiedOwner = { ...owner, verified: false };
const L1 = "00000000-0000-4000-8000-0000000000a1", L9 = "00000000-0000-4000-8000-0000000000a9";
const NOT_FOUND = /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/;

afterEach(() => { vi.resetModules(); vi.doUnmock("@/lib/auth/server"); vi.doUnmock("@/lib/config"); vi.doUnmock("@/lib/admin/server"); vi.doUnmock("@/lib/abuse"); vi.doUnmock("@/lib/campaigns/server"); vi.unstubAllEnvs(); });

function asUser(user: typeof owner | null) {
  vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
  vi.doMock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
  vi.doMock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), getUser: async () => user, supabaseAdmin: () => { throw new Error("service role built before the guard"); } }));
}
type Handler = (req: Request) => Promise<Response>;

describe("non-admins get 404 everywhere", () => {
  for (const [who, user] of [["anon", null], ["free user", free], ["admin email, unverified", unverifiedOwner]] as const) {
    it(`${who}: every method on /api/admin/campaigns`, async () => {
      asUser(user);
      const mod = (await import("@/app/api/admin/campaigns/route")) as unknown as Record<string, Handler | undefined>;
      for (const m of METHODS) {
        const h = mod[m] ?? (m === "HEAD" ? mod.GET : undefined);
        expect(h, m).toBeTypeOf("function");
        await expect(h!(new Request("https://me.test/api/admin/campaigns", { method: m, headers: { origin: "https://me.test" } })), m).rejects.toThrow(NOT_FOUND);
      }
    });
    it(`${who}: /admin/share and /admin/share/qr`, async () => {
      asUser(user);
      const share = await import("@/app/(share)/admin/share/page");
      const qr = await import("@/app/(share)/admin/share/qr/page");
      const layout = await import("@/app/(share)/admin/share/layout");
      const sp = Promise.resolve({});
      await expect(share.default({ searchParams: sp })).rejects.toThrow(NOT_FOUND);
      await expect(qr.default({ searchParams: sp })).rejects.toThrow(NOT_FOUND);
      await expect(layout.default({ children: null })).rejects.toThrow(NOT_FOUND);
    });
  }

  it("the pages are never indexed", async () => {
    asUser(null);
    const layout = await import("@/app/(share)/admin/share/layout");
    expect(layout.metadata.robots).toMatchObject({ index: false, follow: false });
    expect(layout.dynamic).toBe("force-dynamic");
  });

  it("middleware: /api/admin/campaigns is 404 for anon before routing", async () => {
    vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sb.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("DEMO_MODE", "false");
    vi.doMock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }) } }) }));
    vi.doMock("@/lib/maintenance", () => ({ maintenanceOn: async () => false }));
    const { NextRequest } = await import("next/server");
    const { middleware } = await import("@/middleware");
    for (const m of METHODS) expect((await middleware(new NextRequest("http://t/api/admin/campaigns", { method: m }))).status, m).toBe(404);
    vi.doUnmock("@supabase/ssr");
    vi.doUnmock("@/lib/maintenance");
  });
});

describe("admin: /api/admin/campaigns", () => {
  const order: string[] = [];
  const audits: { action: string; target: string | null }[] = [];
  let auditFails = false;
  async function api(method: string, body?: unknown, origin = "https://me.test") {
    order.length = 0; audits.length = 0;
    vi.doMock("@/lib/admin/server", async (orig) => ({
      ...(await orig<object>()),
      requireAdmin: async () => ({ admin: owner, db: {} }),
      audit: async (_c: unknown, action: string, target: string | null) => {
        if (auditFails) throw new Error("down");
        order.push(`audit:${action}`); audits.push({ action, target });
      },
    }));
    vi.doMock("@/lib/abuse", () => ({ rateLimit: async () => null }));
    vi.doMock("@/lib/campaigns/server", () => ({
      listLinks: async () => [{ id: L1, slug: "purdue", name: "Purdue", archived_at: null, scans_today: 1, scans_total: 2, signups_today: 0, signups_total: 1 }],
      createLink: async (_db: unknown, l: { slug: string; name: string }) => {
        order.push(`create:${l.slug}`);
        return l.slug === "taken" ? { ok: false, error: "taken" } : { ok: true, link: { id: "L2", ...l, archived_at: null } };
      },
      archiveLink: async (_db: unknown, id: string) => { order.push(`archive:${id}`); return id === L1 ? { id, slug: "purdue" } : null; },
    }));
    const mod = (await import("@/app/api/admin/campaigns/route")) as unknown as Record<string, Handler>;
    return mod[method]!(new Request("https://me.test/api/admin/campaigns", {
      method, headers: { "content-type": "application/json", origin, host: "me.test" }, body: body === undefined ? undefined : JSON.stringify(body),
    }));
  }
  afterEach(() => { auditFails = false; });

  it("GET lists the links with their counts", async () => {
    const res = await api("GET");
    expect(res.status).toBe(200);
    expect((await res.json()).links[0]).toMatchObject({ slug: "purdue", signups_total: 1 });
  });

  it("create: audit row first, then the link", async () => {
    const res = await api("POST", { action: "create", name: "Purdue dorms", slug: "purdue-dorms" });
    expect(res.status).toBe(200);
    expect(order).toEqual(["audit:campaign.create", "create:purdue-dorms", "audit:campaign.create.done"]);
    expect(audits[0]!.target).toBe("purdue-dorms");
  });

  it("create: a taken slug is a 409 with a plain message", async () => {
    const res = await api("POST", { action: "create", name: "x", slug: "taken" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/already/i);
  });

  it("create: a bad slug or extra fields are a 400 and nothing is written", async () => {
    for (const body of [{ action: "create", name: "x", slug: "Bad Slug" }, { action: "create", name: "", slug: "ok-slug" }, { action: "create", name: "x", slug: "ok-slug", extra: 1 }, { action: "nuke" }]) {
      const res = await api("POST", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(order).toEqual([]);
      vi.resetModules();
    }
  });

  it("archive: audit first; an unknown or already archived link is a 404", async () => {
    expect((await api("POST", { action: "archive", id: L1 })).status).toBe(200);
    expect(order).toEqual(["audit:campaign.archive", `archive:${L1}`, "audit:campaign.archive.done"]);
    vi.resetModules();
    expect((await api("POST", { action: "archive", id: L9 })).status).toBe(404);
  });

  it("a cross-site POST is refused before anything happens", async () => {
    const res = await api("POST", { action: "create", name: "x", slug: "evil" }, "https://evil.test");
    expect(res.status).toBe(403);
    expect(order).toEqual([]);
  });

  it("if the audit row can't be written, nothing changes (500)", async () => {
    auditFails = true;
    const res = await api("POST", { action: "create", name: "x", slug: "nope-x" });
    expect(res.status).toBe(500);
    expect(order).toEqual([]);
  });

  it("other methods: 405 for an admin", async () => {
    for (const m of ["PUT", "PATCH", "DELETE", "OPTIONS"]) {
      // adminOnly405 runs the real guard, so this needs a real (verified, listed) admin
      vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
      vi.doMock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
      vi.doMock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), getUser: async () => owner, supabaseAdmin: () => ({}) }));
      const mod = (await import("@/app/api/admin/campaigns/route")) as unknown as Record<string, Handler>;
      const res = await mod[m]!(new Request("https://me.test/api/admin/campaigns", { method: m, headers: { origin: "https://me.test" } }));
      expect(res.status, m).toBe(405);
      expect(res.headers.get("Allow")).toBe("GET, POST");
      vi.resetModules();
    }
  });
});
