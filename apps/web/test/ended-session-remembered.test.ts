// Dec 26: with the app open, a request behind the page finds the session ended and clears its cookie; the next tap then looked like a new
// visitor's and opened "Create your free account". The middleware remembers it until someone signs in.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

let user: { id: string; email: string; email_confirmed_at: string } | null = null;
const load = async () => {
  vi.resetModules();
  vi.doMock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
  vi.doMock("@/lib/maintenance", () => ({ maintenanceOn: async () => false }));
  vi.doMock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user } }), getSession: async () => ({ data: { session: null } }) } }) }));
  return (await import("@/middleware")).middleware;
};
beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "k"); user = null; });
afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("@supabase/ssr"); vi.doUnmock("@/lib/config"); vi.doUnmock("@/lib/maintenance"); });

const ask = async (path: string, cookie = "") => (await load())(new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));
const set = (r: Response) => r.headers.getSetCookie().find((c) => c.startsWith("me_ended="));

it("a request behind the page finds the session ended: remembered, for 30 days, out of reach of scripts", async () => {
  const c = set(await ask("/api/watchlist", "sb-abc-auth-token=x"));
  expect(c).toMatch(/^me_ended=1;/);
  expect(c).toMatch(/Max-Age=2592000/i);
  expect(c).toMatch(/HttpOnly/i);
});
it("the next tap, its session cookie gone: Log in, not Sign up", async () => {
  expect((await ask("/account", "me_ended=1")).headers.get("location")).toContain("/login?next=%2Faccount&ended=1");
});
it("signed in again: forgotten", async () => {
  user = { id: "u1", email: "a@example.com", email_confirmed_at: "2026-01-01" };
  expect(set(await ask("/account", "sb-abc-auth-token=x; me_ended=1"))).toMatch(/^me_ended=;/);
});
it("a new visitor gets no such cookie, and Sign up as before", async () => {
  const r = await ask("/account");
  expect(set(r)).toBeUndefined();
  expect(r.headers.get("location")).toContain("/signup?next=%2Faccount");
});
it("an account deleted here: Sign up, whatever a late answer behind the page wrote, and that is cleared", async () => {
  const r = await ask("/account", "me_deleted=1; me_ended=1");
  expect(r.headers.get("location")).toContain("/signup?next=%2Faccount");
  expect(set(r)).toMatch(/^me_ended=;/);
  expect(set(await ask("/api/watchlist", "me_deleted=1; sb-abc-auth-token=x"))).toBeUndefined();
});
it("signed in again after deleting: that is forgotten too", async () => {
  user = { id: "u2", email: "b@example.com", email_confirmed_at: "2026-01-01" };
  expect((await ask("/account", "sb-abc-auth-token=x; me_deleted=1")).headers.getSetCookie().some((c) => c.startsWith("me_deleted=;"))).toBe(true);
});
