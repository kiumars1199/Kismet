// Dec 26: the page asks /api/me who is there. During a bad moment at the account service it answered "nobody", and the page took that as
// final: a signed-in page became the signed-out one for the rest of the visit. No answer is not "signed out".
import { beforeEach, expect, it, vi } from "vitest";

type Why = { data: { user: { id: string } | null }; error: { name: string; status?: number } | null };
const h = vi.hoisted(() => ({ jar: new Map<string, string>(), deleted: [] as string[], mes: [] as { user: { id: string; email: string } | null; tier: string }[], why: null as null | Why | "throws", asked: 0 }));
vi.mock("next/headers", () => ({ cookies: async () => ({
  getAll: () => [...h.jar].map(([name, value]) => ({ name, value })), get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined),
  delete: (n: string) => { h.deleted.push(n); h.jar.delete(n); }, set: (n: string, v: string) => void h.jar.set(n, v),
}) }));
vi.mock("@/lib/admin/core", () => ({ isAdminEmail: () => false }));
vi.mock("@/lib/auth/server", () => ({
  adminEnabled: () => false, authEnabled: () => true, supabaseAdmin: () => ({}),
  getMe: async () => h.mes[0]!, getUser: async () => (h.mes.length > 1 ? h.mes.shift()! : h.mes[0]!).user, meFor: async () => h.mes[0]!,
  supabaseServer: async () => ({ auth: { getUser: async () => { h.asked++; if (h.why === "throws") throw new Error("socket hang up"); return h.why!; } } }),
}));
vi.mock("@/lib/repo/server", () => ({ syncTopicsCookie: async () => {} }));
vi.mock("@/lib/billing/stripe", () => ({ billingMode: () => "api" }));
vi.mock("@/lib/config", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/beta", () => ({ navFeatures: () => [] }));
const { GET } = await import("@/app/api/me/route");
const { holdsSession, authDown } = await import("@/lib/auth/service-down");

const NOBODY = { user: null, tier: "free" };
const SOMEONE = { user: { id: "u1", email: "a@example.com" }, tier: "pro" };
const NO_ANSWER: Why = { data: { user: null }, error: { name: "AuthRetryableFetchError", status: 0 } };
const ENDED: Why = { data: { user: null }, error: { name: "AuthApiError", status: 403 } };
beforeEach(() => { h.jar = new Map([["sb-abc-auth-token", "x"], ["me_topics", "u1.sports"]]); h.deleted = []; h.mes = [NOBODY]; h.why = NO_ANSWER; h.asked = 0; });

it("holds a session, no answer from the account service: 'not known yet' (503), never 'nobody', and the topics stay", async () => {
  const r = await GET();
  expect(r.status).toBe(503);
  expect(r.headers.get("cache-control")).toBe("private, no-store");
  expect((await r.json()).user).toBeUndefined();
  expect(h.deleted).toEqual([]);
});
it("the same when the call itself throws, or the service answers 5xx", async () => {
  h.why = "throws";
  expect((await GET()).status).toBe(503);
  h.why = { data: { user: null }, error: { name: "AuthApiError", status: 500 } };
  expect((await GET()).status).toBe(503);
});
it("the second ask answers: the account and its plan, as if nothing happened", async () => {
  h.mes = [NOBODY, SOMEONE];
  h.why = { data: { user: { id: "u1" } }, error: null };
  const r = await GET();
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ user: { id: "u1" }, tier: "pro" });
});
it("a session that really ended: 'nobody', as before, and the topics hint goes", async () => {
  h.why = ENDED;
  const r = await GET();
  expect(r.status).toBe(200);
  expect((await r.json()).user).toBeNull();
  expect(h.deleted).toEqual(["me_topics"]);
});
it("a visitor with no session is not asked about twice: 'nobody', as before", async () => {
  h.jar = new Map();
  const r = await GET();
  expect(r.status).toBe(200);
  expect((await r.json()).user).toBeNull();
  expect(h.asked).toBe(0);
});
it("signed in: answered at once, with no second ask", async () => {
  h.mes = [SOMEONE];
  expect(await (await GET()).json()).toMatchObject({ user: { id: "u1" } });
  expect(h.asked).toBe(0);
});
it("the page reads 503 as 'not known yet': it keeps what it shows and asks again", async () => {
  vi.resetModules();
  const answers = [new Response("{}", { status: 503 }), Response.json({ ...SOMEONE, demo: false, auth: true, billing: true })];
  vi.stubGlobal("fetch", vi.fn(async () => answers.shift()!));
  vi.useFakeTimers();
  const me = await import("@/lib/me");
  expect(await me.loadMe()).toBeNull();
  expect(me.currentMe()).toBeNull();   // unknown, not "signed out"
  await vi.advanceTimersByTimeAsync(me.ME_RETRY_MS[0]! + 50);
  expect(me.currentMe()?.user?.id).toBe("u1");
  vi.useRealTimers(); vi.unstubAllGlobals();
});
it("the session-cookie rule is the middleware's own", async () => {
  const { hadSession } = await import("@/middleware");
  for (const names of [["sb-abc-auth-token"], ["sb-abc-auth-token.0", "sb-abc-auth-token.1"], ["sb-abc-auth-token-code-verifier"], ["me_ended"], [], ["sb--auth-token"], ["x-sb-abc-auth-token"]]) expect(holdsSession(names), names.join()).toBe(hadSession(names));
  expect(authDown({ name: "AuthPKCEGrantCodeExchangeError", status: 500 })).toBe(false);
  expect(authDown(null)).toBe(false);
});
