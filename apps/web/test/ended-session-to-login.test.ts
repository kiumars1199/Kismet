// A browser whose session has ended (signed out everywhere, a 4th device signed in, a new password) still sends its old sign-in cookie on
// the next visit. That person has an account, and the wall sent them to "Create your free account" (Dec 25). They go to Log in now, with
// the page they wanted kept. A visitor with no such cookie still gets Sign up.
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { accountWall, hadSession } from "@/middleware";

const to = (r: Response | null) => { const u = new URL(r!.headers.get("location")!); return u.pathname + u.search; };

describe("hadSession", () => {
  it("the sign-in session cookie, whole or in parts", () => {
    expect(hadSession(["sb-abcdefgh-auth-token"])).toBe(true);
    expect(hadSession(["me_tz", "sb-abcdefgh-auth-token.0", "sb-abcdefgh-auth-token.1"])).toBe(true);
    expect(hadSession(["sb-127-auth-token"])).toBe(true);
  });
  it("not the sign-in-in-progress cookie, and not any other cookie", () => {
    expect(hadSession(["sb-abcdefgh-auth-token-code-verifier"])).toBe(false);
    expect(hadSession(["me_tz", "me_invite", "us_state", "me_topics"])).toBe(false);
    expect(hadSession(["xsb-abc-auth-token-old", "auth-token"])).toBe(false);
    expect(hadSession([])).toBe(false);
  });
});

describe("the wall", () => {
  it("a browser that had a session: Log in, and the page they wanted is kept", () => {
    // ended=1: Log in says why they are there (AuthPage ENDED_LINE)
    expect(to(accountWall(new NextRequest("http://localhost:3100/account"), true))).toBe("/login?next=%2Faccount&ended=1");
    expect(to(accountWall(new NextRequest("http://localhost:3100/bets?range=2"), true))).toBe(`/login?next=${encodeURIComponent("/bets?range=2")}&ended=1`);
  });
  it("a new visitor: Sign up, as before", () => {
    expect(to(accountWall(new NextRequest("http://localhost:3100/account")))).toBe("/signup?next=%2Faccount");
    expect(to(accountWall(new NextRequest("http://localhost:3100/account"), false))).toBe("/signup?next=%2Faccount");
  });
  it("public pages and API answers do not change with it", async () => {
    expect(accountWall(new NextRequest("http://localhost:3100/pricing"), true)).toBeNull();
    expect(accountWall(new NextRequest("http://localhost:3100/"), true)).toBeNull();
    const api = accountWall(new NextRequest("http://localhost:3100/api/watchlist"), true)!;
    expect(api.status).toBe(401);
    expect(((await api.json()) as { signin: string }).signin).toBe("/login");
  });
});
