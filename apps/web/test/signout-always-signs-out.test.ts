// Dec 26: Sign out did not always sign out. Over the sign-in limit (a few wrong passwords, then Sign out) the refusal came back as a page
// of raw JSON, still signed in. And when the account service did not answer, "Sign out everywhere" said nothing about the other devices.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ limited: false, error: null as null | { name: string; status?: number }, throws: false, on: true }));
const signOut = vi.fn(async () => { if (h.throws) throw new TypeError("fetch failed"); return { error: h.error }; });
vi.mock("@/lib/abuse", () => ({ clientKey: () => "k", rateLimit: async () => (h.limited ? Response.json({ error: "Too many requests" }, { status: 429 }) : null) }));
vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), authEnabled: () => h.on, sameOrigin: () => true, supabaseServer: async () => ({ auth: { signOut } }) }));
beforeEach(() => { Object.assign(h, { limited: false, error: null, throws: false, on: true }); signOut.mockClear(); });
afterEach(() => vi.resetModules());

const COOKIE = "tz=America%2FNew_York; sb-abc-auth-token.0=aaa; sb-abc-auth-token.1=bbb; sb-abc-auth-token-code-verifier=v; me_topics=x";
const post = async (everywhere = false) => (await import("@/app/api/auth/signout/route")).POST(new Request("http://localhost/api/auth/signout", {
  method: "POST", headers: { origin: "http://localhost", cookie: COOKIE, "content-type": "application/x-www-form-urlencoded" }, body: everywhere ? "scope=global" : "",
}));
const cleared = (r: Response) => r.headers.getSetCookie().filter((c) => /^sb-/.test(c) && /Max-Age=0/i.test(c)).map((c) => c.split("=")[0]).sort();
const to = (r: Response) => new URL(r.headers.get("location")!).pathname + new URL(r.headers.get("location")!).search;
const DOWN = { name: "AuthRetryableFetchError", status: 0 };

it("over the sign-in limit: still signed out here, on the home page, not a page of JSON; the account service is not asked", async () => {
  h.limited = true;
  const r = await post();
  expect(r.status).toBe(303);
  expect(to(r)).toBe("/");
  expect(cleared(r)).toEqual(["sb-abc-auth-token.0", "sb-abc-auth-token.1"]);
  expect(signOut).not.toHaveBeenCalled();
  expect(r.headers.getSetCookie().some((c) => c.startsWith("me_ended=1"))).toBe(true);
});
it.each([["answers with an error", () => { h.error = DOWN; }], ["does not answer at all", () => { h.throws = true; }]])("the account service %s: this device is signed out all the same", async (_n, set) => {
  set();
  const r = await post();
  expect(to(r)).toBe("/");
  expect(cleared(r)).toEqual(["sb-abc-auth-token.0", "sb-abc-auth-token.1"]);
});
it.each([["the account service is down", () => { h.error = DOWN; }], ["over the limit", () => { h.limited = true; }]])("Sign out everywhere, and %s: signed out here, and told the other devices are not", async (_n, set) => {
  set();
  const r = await post(true);
  expect(to(r)).toBe("/login?error=others");
  expect(cleared(r)).toEqual(["sb-abc-auth-token.0", "sb-abc-auth-token.1"]);
});
it("it worked: the home page, as before, and nothing extra is cleared here (the account library already did)", async () => {
  for (const everywhere of [false, true]) {
    const r = await post(everywhere);
    expect(to(r)).toBe("/");
    expect(cleared(r)).toEqual([]);
  }
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }], [{ scope: "global" }]]);
});
it("accounts switched off: the limit still answers as it did", async () => {
  h.on = false; h.limited = true;
  expect((await post()).status).toBe(429);
});
it("only the session cookies are named: not the sign-in-in-progress one, not ours", async () => {
  const { sessionCookies } = await import("@/lib/auth/service-down");
  expect(sessionCookies(COOKIE)).toEqual(["sb-abc-auth-token.0", "sb-abc-auth-token.1"]);
  expect(sessionCookies("sb-abc-auth-token=x")).toEqual(["sb-abc-auth-token"]);
  expect(sessionCookies(null)).toEqual([]);
});
