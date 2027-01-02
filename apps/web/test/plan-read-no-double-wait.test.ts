// Dec 26: with the database down, each "who am I?" took 14 s to fail: the database client repeats a read by itself for 7 s when it gets
// no answer or "not ready" (lib/db-retried.ts), and the plan read then asked a second time on top. My bets said "Loading…" twice as long.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ reads: [] as { data: unknown; error: null | { message: string }; status?: number }[], asked: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({
  auth: { getUser: async () => ({ data: { user: { id: "u1", email: "a@example.com", email_confirmed_at: "2026-01-01", app_metadata: {} } } }), getSession: async () => ({ data: { session: null } }) },
  from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => {
    if (t !== "subscriptions") return { data: null, error: null };
    h.asked++;
    return h.reads.length > 1 ? h.reads.shift()! : h.reads[0]!;
  } }) }) }),
}) }));
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "k");
const { getMe } = await import("@/lib/auth/server");
const { clientRetried } = await import("@/lib/db-retried");

const PRO = { data: { tier: "pro", status: "active" }, error: null, status: 200 };
const failed = (status?: number) => ({ data: null, error: { message: "no answer" }, ...(status === undefined ? {} : { status }) });
beforeEach(() => { h.asked = 0; });

it.each([0, 503, 520])("a failure the client already repeated (status %i): not asked again, and still never read as 'Free'", async (status) => {
  h.reads = [failed(status), PRO];
  await expect(getMe()).rejects.toThrow(/subscriptions read failed/);
  expect(h.asked).toBe(1);
});
it.each([500, 502, 504, undefined])("a failure it did not repeat (status %s): asked once more, as before", async (status) => {
  h.reads = [failed(status), PRO];
  expect((await getMe()).tier).toBe("pro");
  expect(h.asked).toBe(2);
});
it("a read that works is asked once", async () => {
  h.reads = [PRO];
  expect((await getMe()).tier).toBe("pro");
  expect(h.asked).toBe(1);
});
it("the rule: no answer at all, or 'not ready'", () => {
  expect([0, 503, 520].every(clientRetried)).toBe(true);
  expect([200, 400, 401, 500, 502, 504, undefined].some(clientRetried)).toBe(false);
});
