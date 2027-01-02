// Dec 23 (Marc): "Your plan includes 100 alerts" with none saved. The database didn't know the account had Premium, and paid plans have no alert limit now.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tier } from "@/lib/entitlements";
import { fakeSupabase } from "./fakeSupabase";

afterEach(() => { vi.doUnmock("@/lib/auth/server"); vi.doUnmock("@/lib/config"); vi.unstubAllEnvs(); vi.resetModules(); });

const alert = { name: "Closing soon", enabled: true, kind: "closing_soon", query: null, market_id: null, side_index: null, threshold: null,
  channels: ["inapp"], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null };
const view = { name: "p", emoji: null, query: {}, columns: null, sort: null, is_default: false, position: 0 };
const refusal = (n: number) => ({ code: "P0001", message: `plan_quota: your plan allows ${n} alert_rules`, hint: String(n) });

async function save(tier: Tier, name: string, row: object, error: object, service = true) {
  const admin: Record<string, unknown>[] = [];
  vi.resetModules();
  vi.doMock("@/lib/auth/server", () => ({
    COOKIE_OPTIONS: {}, authEnabled: () => true, adminEnabled: () => service, getTier: async () => tier, sameOrigin: () => true, supabaseServer: async () => null,
    supabaseAdmin: () => ({ from: () => ({ insert: (r: Record<string, unknown>) => { admin.push(r); return { select: () => ({ single: async () => ({ data: { id: "1", ...r }, error: null }) }) }; } }) }),
  }));
  const { insertRow } = await import("@/lib/repo/server");
  const db = { from: () => ({ select: async () => ({ count: 0 }), insert: () => ({ select: () => ({ single: async () => ({ data: null, error }) }) }) }) };
  return { res: await insertRow({ db: db as never, userId: "marc" }, name, row), admin };
}

describe("a paid plan the database is stricter than", () => {
  it("an admin the database counts as Free can save an alert, on their own account", async () => {
    const { res, admin } = await save("premium", "alert_rules", alert, refusal(0));
    expect(res.status).toBe(200);
    expect(admin).toEqual([expect.objectContaining({ name: "Closing soon", user_id: "marc" })]);
    expect(await res.json()).not.toHaveProperty("user_id");
  });
  it("Pro has no alert limit: the database's old 20 doesn't stop the 21st", async () => {
    expect((await save("pro", "alert_rules", alert, refusal(20))).res.status).toBe(200);
  });
  it("Free is still refused, and so is a race at a limit the plan really has", async () => {
    const free = await save("free", "presets", view, refusal(1));
    expect([free.res.status, free.admin]).toEqual([403, []]);
    const race = await save("pro", "presets", view, refusal(25));
    expect([race.res.status, race.admin]).toEqual([403, []]);
  });
  it("any other database error is never retried past the row rules", async () => {
    const r = await save("premium", "alert_rules", alert, { code: "42501", message: "row-level security" });
    expect([r.res.status, r.admin]).toEqual([400, []]);
  });
});

describe("the background run", () => {
  const rule = (id: number, user_id: string) => ({ ...alert, id: String(id), user_id, created_at: "2026-12-01T00:00:00Z" });
  const pro = (user_id: string) => ({ user_id, tier: "pro" });
  const src = { fetchMarkets: async () => [] } as never;

  it("reads every alert, past the 1,000 rows one read returns", async () => {
    const { runServerAlerts } = await import("@/lib/alerts-server");
    const rules = Array.from({ length: 1500 }, (_, i) => rule(i, i < 1499 ? "a" : "b"));
    const counts = await runServerAlerts(fakeSupabase({ alert_rules: rules, subscriptions: [pro("a"), pro("b")] }) as never, src);
    expect([counts.users, counts.rules]).toEqual([2, 1500]);
  });

  it("runs an admin's alerts though the database has them on Free; a lapsed plan stays off", async () => {
    vi.stubEnv("ADMIN_EMAILS", "owner@kismet.test");
    vi.doMock("@/lib/config", async (real) => ({ ...(await real<object>()), DEMO_MODE: false }));
    const { runServerAlerts } = await import("@/lib/alerts-server");
    const db = fakeSupabase({ alert_rules: [rule(1, "owner"), rule(2, "lapsed")], subscriptions: [] });
    const people: Record<string, string> = { owner: "owner@kismet.test", lapsed: "someone@kismet.test" };
    db.auth.admin.getUserById = (async (id: string) => ({ data: { user: { id, email: people[id], email_confirmed_at: "2026-11-01" } }, error: null })) as never;
    const counts = await runServerAlerts(db as never, src);
    expect([counts.users, counts.rules]).toEqual([1, 1]);
  });
});
