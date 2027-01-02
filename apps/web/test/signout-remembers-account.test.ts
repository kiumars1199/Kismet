// Dec 26: Back after signing out asks for the page just left (Account, My bets). It opened "Create your free account" for someone who
// has an account. Sign out now leaves the same mark an ended session does (middleware.ts), so that page opens Log in.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => ({ error: null }));
let on = true;
vi.mock("@/lib/abuse", () => ({ clientKey: () => "k", rateLimit: async () => null }));
vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), authEnabled: () => on, sameOrigin: (r: Request) => r.headers.get("origin") === "http://localhost", supabaseServer: async () => ({ auth: { signOut } }) }));
beforeEach(() => { on = true; signOut.mockClear(); });
afterEach(() => vi.resetModules());

const post = async (origin = "http://localhost", body = "") => (await import("@/app/api/auth/signout/route")).POST(new Request("http://localhost/api/auth/signout", { method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" }, body }));
const mark = (r: Response) => r.headers.getSetCookie().find((c) => c.startsWith("me_ended="));

it("signing out is remembered for 30 days, out of reach of scripts, and the session is ended", async () => {
  const r = await post();
  expect(r.status).toBe(303);
  expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(mark(r)).toMatch(/^me_ended=1;/);
  expect(mark(r)).toMatch(/Max-Age=2592000/i);
  expect(mark(r)).toMatch(/HttpOnly/i);
  expect(mark(r)).toMatch(/SameSite=lax/i);
});
it("sign out everywhere too", async () => {
  const r = await post("http://localhost", "scope=global");
  expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  expect(mark(r)).toMatch(/^me_ended=1;/);
});
it("a request from another site signs nobody out and leaves no mark", async () => {
  const r = await post("https://evil.example");
  expect(r.status).toBe(403);
  expect(signOut).not.toHaveBeenCalled();
  expect(mark(r)).toBeUndefined();
});
it("with sign-in switched off there are no accounts: no mark", async () => {
  on = false;
  expect(mark(await post())).toBeUndefined();
});

// The wall's redirect depends on who asks. A browser replays a kept redirect on Back without asking the server, so the wall a new visitor
// met ("Create your free account") came back after they had signed up and out. It is never kept now.
it("the account wall's redirect is never kept by the browser, for a new visitor and for a known one", async () => {
  const { NextRequest } = await import("next/server");
  const { accountWall } = await import("@/middleware");
  for (const known of [false, true]) {
    const r = accountWall(new NextRequest("http://localhost/account"), known)!;
    expect(r.status).toBe(307);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("location")).toContain(known ? "/login?next=%2Faccount&ended=1" : "/signup?next=%2Faccount");
  }
});
