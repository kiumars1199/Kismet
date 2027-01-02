// Dec 26: every request asks the account service who is there. When that call failed for a moment, a browser holding a session was
// treated as signed out: Log in under "You were signed out", and the browser marked as one whose session ended. No answer is not "signed out".
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Answer = { data: { user: { id: string; email: string; email_confirmed_at: string } | null }; error: { name: string; status?: number; message: string } | null };
const USER = { id: "u1", email: "a@example.com", email_confirmed_at: "2026-01-01" };
const IN: Answer = { data: { user: USER }, error: null };
const NO_ANSWER: Answer = { data: { user: null }, error: { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" } };
const ENDED: Answer = { data: { user: null }, error: { name: "AuthApiError", status: 403, message: "session_not_found" } };
let answers: Answer[] = [];
let asked = 0;
const load = async () => {
  vi.resetModules();
  vi.doMock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
  vi.doMock("@/lib/maintenance", () => ({ maintenanceOn: async () => false }));
  vi.doMock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: async () => { asked++; return answers.length > 1 ? answers.shift()! : answers[0]!; }, getSession: async () => ({ data: { session: null } }) } }) }));
  return (await import("@/middleware")).middleware;
};
beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "k"); asked = 0; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("@supabase/ssr"); vi.doUnmock("@/lib/config"); vi.doUnmock("@/lib/maintenance"); });

const SESSION = "sb-abc-auth-token=x";
const ask = async (path: string, cookie = "", method = "GET") => (await load())(new NextRequest(`http://localhost${path}`, { method, headers: cookie ? { cookie } : {} }));
const cookieSet = (r: Response, name: string) => r.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));

it("no answer, then an answer: the page opens as if nothing happened", async () => {
  answers = [NO_ANSWER, IN];
  const r = await ask("/account", SESSION);
  expect(asked).toBe(2);
  expect(r.headers.get("location")).toBeNull();
  expect(cookieSet(r, "me_ended")).toBeUndefined();
});
it("no answer twice, a page: Log in says sign-in isn't available right now, never 'You were signed out', and keeps where they were going", async () => {
  answers = [NO_ANSWER];
  const r = await ask("/account?from=menu", SESSION);
  expect(asked).toBe(2);
  const to = r.headers.get("location")!;
  expect(to).toContain("/login?next=%2Faccount%3Ffrom%3Dmenu&error=unavailable");
  expect(to).not.toContain("ended=1");
  expect(r.headers.get("cache-control")).toBe("private, no-store");
});
it("no answer twice: the browser is not marked as signed out, and its topics are kept", async () => {
  answers = [NO_ANSWER];
  const r = await ask("/account", `${SESSION}; me_topics=u1.sports`);
  expect(cookieSet(r, "me_ended")).toBeUndefined();
  expect(cookieSet(r, "me_topics")).toBeUndefined();
});
it("no answer twice, a request behind the page: 'try again', not 'sign in'", async () => {
  answers = [NO_ANSWER];
  const r = await ask("/api/watchlist", SESSION, "POST");
  expect(r.status).toBe(503);
  expect(r.headers.get("retry-after")).toBe("5");
  const body = await r.json();
  expect(body).toEqual({ error: "Couldn't check your sign-in just now. Try again in a moment." });
  expect(cookieSet(r, "me_ended")).toBeUndefined();
});
it.each([{ name: "AuthRetryableFetchError", status: 503, message: "HTTP 503" }, { name: "AuthApiError", status: 500, message: "Database error" }])("a server error from the service ($name $status) is no answer too", async (error) => {
  answers = [{ data: { user: null }, error }];
  expect((await ask("/account", SESSION)).headers.get("location")).toContain("error=unavailable");
});
it("nobody gets in without an answer: a public page still opens, a private one never does", async () => {
  answers = [NO_ANSWER];
  expect((await ask("/pricing", SESSION)).headers.get("location")).toBeNull();
  expect((await ask("/account", SESSION)).status).toBe(307);
});
it("a session that really ended is asked once and answers as before: remembered, Log in under 'You were signed out'", async () => {
  answers = [ENDED];
  const r = await ask("/account", SESSION);
  expect(asked).toBe(1);
  expect(r.headers.get("location")).toContain("/login?next=%2Faccount&ended=1");
  expect(cookieSet(r, "me_ended")).toMatch(/^me_ended=1;/);
  expect((await ask("/api/watchlist", SESSION)).status).toBe(401);
});
it("a visitor with no session is asked once and gets Sign up as before, whatever the service does", async () => {
  answers = [NO_ANSWER];
  const r = await ask("/account");
  expect(asked).toBe(1);
  expect(r.headers.get("location")).toContain("/signup?next=%2Faccount");
});
it("signed in is asked once", async () => {
  answers = [IN];
  expect((await ask("/account", SESSION)).headers.get("location")).toBeNull();
  expect(asked).toBe(1);
});
