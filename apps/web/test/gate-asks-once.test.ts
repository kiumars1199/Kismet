// Dec 26: the gate asked the account service "who is this?" on every request, and one page load is about sixteen requests. It now
// remembers a verified "yes" for 3 s, per session (lib/auth/who-memo.ts). Pages and saves still ask for themselves.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { REMEMBER_MS, SPARE_MS, _forgetWho, keep, recall, sessionKey } from "@/lib/auth/who-memo";

const T0 = Date.parse("2026-12-26T12:00:00Z");
const HOUR = T0 / 1000 + 3_600;   // a token with an hour left
beforeEach(() => { _forgetWho(); });

describe("the memory", () => {
  it("a verified user is remembered for 3 s, and then not", () => {
    keep("k", { id: "u1" }, HOUR, T0);
    expect(recall("k", T0)).toEqual({ id: "u1" });
    expect(recall("k", T0 + REMEMBER_MS - 1)).toEqual({ id: "u1" });
    expect(recall("k", T0 + REMEMBER_MS)).toBeNull();
    expect(REMEMBER_MS).toBe(3_000);
  });
  it("per session: another browser's is not this one's", () => {
    keep("a", { id: "u1" }, HOUR, T0);
    expect(recall("b", T0)).toBeNull();
    expect(recall(null, T0)).toBeNull();
  });
  it("never kept: nobody, no session, a token whose end is unknown, or one about to run out", () => {
    keep("k", null, HOUR, T0);
    keep(null, { id: "u1" }, HOUR, T0);
    keep("k2", { id: "u1" }, undefined, T0);
    keep("k3", { id: "u1" }, T0 / 1000 + SPARE_MS / 1000, T0);   // exactly a minute left: asked about, so the gate renews it
    for (const k of ["k", "k2", "k3"]) expect(recall(k, T0)).toBeNull();
  });
  it("a token with just over a minute left is remembered only up to that minute", () => {
    keep("k", { id: "u1" }, T0 / 1000 + 61, T0);
    expect(recall("k", T0 + 999)).toEqual({ id: "u1" });
    expect(recall("k", T0 + 1_000)).toBeNull();
  });
  it("it cannot grow without end", () => {
    for (let i = 0; i < 5_000; i++) keep(`k${i}`, { id: i }, HOUR, T0);
    expect(recall("k4999", T0)).toEqual({ id: 4999 });   // the newest is always kept
    let held = 0;
    for (let i = 0; i < 5_000; i++) if (recall(`k${i}`, T0)) held++;
    expect(held).toBeLessThanOrEqual(2_000);
  });
  it("the session's name: its sign-in cookies only, in any order, values included; none = null", () => {
    const a = sessionKey([{ name: "tz", value: "x" }, { name: "sb-abc-auth-token.1", value: "22" }, { name: "sb-abc-auth-token.0", value: "11" }]);
    const b = sessionKey([{ name: "sb-abc-auth-token.0", value: "11" }, { name: "sb-abc-auth-token.1", value: "22" }, { name: "me_topics", value: "y" }]);
    expect(a).toBe(b);
    expect(sessionKey([{ name: "sb-abc-auth-token.0", value: "11" }, { name: "sb-abc-auth-token.1", value: "23" }])).not.toBe(a);   // a renewed token is another session to it
    expect(sessionKey([{ name: "sb-abc-auth-token-code-verifier", value: "v" }, { name: "tz", value: "x" }])).toBeNull();
  });
});

// The gate itself.
type Answer = { data: { user: { id: string; email: string; email_confirmed_at: string } | null }; error: { name: string; status?: number; message: string } | null };
const IN: Answer = { data: { user: { id: "u1", email: "a@example.com", email_confirmed_at: "2026-01-01" } }, error: null };
const ENDED: Answer = { data: { user: null }, error: { name: "AuthApiError", status: 403, message: "session_not_found" } };
const NO_ANSWER: Answer = { data: { user: null }, error: { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" } };
const g = { answers: [] as Answer[], asked: 0, session: null as null | { access_token: string; expires_at: number }, renews: false };
describe("the gate", () => {
  let gate: (typeof import("@/middleware"))["middleware"];
  beforeEach(async () => {
    vi.useFakeTimers({ now: T0 });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "k");
    vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(g, { answers: [IN], asked: 0, session: { access_token: "a.b.c", expires_at: HOUR }, renews: false });
    vi.resetModules();
    vi.doMock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
    vi.doMock("@/lib/maintenance", () => ({ maintenanceOn: async () => false }));
    vi.doMock("@/lib/auth/app-token", () => ({ isAppToken: (t?: string) => t === "app" }));
    vi.doMock("@supabase/ssr", () => ({ createServerClient: (_u: string, _k: string, o: { cookies: { setAll: (l: { name: string; value: string; options: object }[]) => void } }) => ({ auth: {
      getUser: async () => { g.asked++; if (g.renews) o.cookies.setAll([{ name: "sb-abc-auth-token", value: "renewed", options: {} }]); return g.answers.length > 1 ? g.answers.shift()! : g.answers[0]!; },
      getSession: async () => ({ data: { session: g.session } }),
    } }) }));
    gate = (await import("@/middleware")).middleware;
    (await import("@/lib/auth/who-memo"))._forgetWho();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); for (const m of ["@supabase/ssr", "@/lib/config", "@/lib/maintenance", "@/lib/auth/app-token"]) vi.doUnmock(m); });
  const ask = (path: string, cookie = "sb-abc-auth-token=x", method = "GET") => gate(new NextRequest(`http://localhost${path}`, { method, headers: cookie ? { cookie } : {} }));
  const opened = (r: Response) => r.headers.get("location") === null && r.status < 400;

  it("one page load, sixteen requests: the account service is asked once, and every one of them is let in", async () => {
    for (const p of ["/account", "/api/me", "/api/data", "/api/state", "/bets", "/combos", "/api/flags", "/api/meta", "/account", "/api/me", "/api/data", "/api/state", "/bets", "/combos", "/api/flags", "/api/meta"]) expect(opened(await ask(p))).toBe(true);
    expect(g.asked).toBe(1);
  });
  it("after 3 s it asks again", async () => {
    await ask("/account");
    vi.setSystemTime(T0 + REMEMBER_MS);
    await ask("/account");
    expect(g.asked).toBe(2);
  });
  it("a session that ended elsewhere is found out on the first ask after those 3 s: Log in, marked as ended, as before", async () => {
    await ask("/account");
    g.answers = [ENDED];
    expect(opened(await ask("/account"))).toBe(true);   // within the 3 s: let through to a page that asks for itself
    vi.setSystemTime(T0 + REMEMBER_MS);
    const r = await ask("/account");
    expect(r.headers.get("location")).toContain("/login?next=%2Faccount&ended=1");
    expect(r.headers.getSetCookie().some((c) => c.startsWith("me_ended=1"))).toBe(true);
  });
  it("another browser, or this one after signing out, is asked about: nothing of the first one's is used", async () => {
    await ask("/account");
    g.answers = [ENDED];
    expect((await ask("/account", "sb-abc-auth-token=someone-else")).headers.get("location")).toContain("/login");
    expect((await ask("/account", "")).headers.get("location")).toContain("/signup?next=%2Faccount");
    expect(g.asked).toBe(3);
  });
  it("'nobody' is never remembered: signing in right after is seen at once", async () => {
    g.answers = [ENDED];
    await ask("/account");
    g.answers = [IN];
    expect(opened(await ask("/account"))).toBe(true);
    expect(g.asked).toBe(2);
  });
  it("'no answer' is never remembered either", async () => {
    g.answers = [NO_ANSWER];
    expect((await ask("/account")).headers.get("location")).toContain("error=unavailable");
    g.answers = [IN];
    expect(opened(await ask("/account"))).toBe(true);
  });
  it("a token renewed on this request is not remembered: the browser still holds the old one, and the gate must keep answering it", async () => {
    g.renews = true;
    await ask("/account"); await ask("/account");
    expect(g.asked).toBe(2);
  });
  it("a token about to run out is asked about every time, so it is renewed in good time", async () => {
    g.session = { access_token: "a.b.c", expires_at: T0 / 1000 + 30 };
    await ask("/account"); await ask("/account");
    expect(g.asked).toBe(2);
  });
  it("an app token is refused each time, and never remembered as a user", async () => {
    g.session = { access_token: "app", expires_at: HOUR };
    for (let i = 0; i < 2; i++) expect((await ask("/account")).headers.get("location")).toContain("/login");
    expect(g.asked).toBe(2);
  });
  it("a visitor with no session is never asked about twice as much, or remembered", async () => {
    g.answers = [{ data: { user: null }, error: { name: "AuthSessionMissingError", status: 400, message: "missing" } }];
    expect(opened(await ask("/about", ""))).toBe(true);
    expect(opened(await ask("/about", ""))).toBe(true);
    expect(g.asked).toBe(2);   // as before: once per request (the account client answers these without a network call)
  });
});
