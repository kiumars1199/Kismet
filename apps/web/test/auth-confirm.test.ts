import { describe, expect, it, vi } from "vitest";

let signedIn = false;
const getUser = vi.fn(async () => ({ data: { user: signedIn ? { id: "u1" } : null } }));
const exchange = vi.fn();
const verifyOtp = vi.fn(async () => ({ data: { user: null }, error: { message: "bad" } }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  authEnabled: () => true,
  supabaseServer: async () => ({ auth: { verifyOtp, exchangeCodeForSession: exchange, getUser } }),
}));
const { GET, POST } = await import("@/app/auth/callback/route");

describe("emailed sign-in links need a tap on our own page (audit, Dec 12)", () => {
  it("GET with a token_hash signs nobody in: it goes to /auth/confirm", async () => {
    const res = await GET(new Request("https://kismetodds.com/auth/callback?token_hash=abc&type=magiclink&next=/bets"));
    expect(res.status).toBe(303);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/auth/confirm");
    expect(to.searchParams.get("token_hash")).toBe("abc");
    expect(to.searchParams.get("next")).toBe("/bets");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
  it("a POST from another site is refused before the link is used", async () => {
    const body = new URLSearchParams({ token_hash: "abc", type: "magiclink" });
    const res = await POST(new Request("https://kismetodds.com/auth/callback", { method: "POST", body, headers: { origin: "https://evil.test", "content-type": "application/x-www-form-urlencoded" } }));
    expect(res.headers.get("location")).toContain("/login?error=link");
    const noOrigin = await POST(new Request("https://kismetodds.com/auth/callback", { method: "POST", body, headers: { "sec-fetch-site": "cross-site", "content-type": "application/x-www-form-urlencoded" } }));
    expect(noOrigin.headers.get("location")).toContain("/login?error=link");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
  it("our own page's POST uses the link", async () => {
    const body = new URLSearchParams({ token_hash: "abc", type: "magiclink", next: "/bets" });
    const res = await POST(new Request("https://kismetodds.com/auth/callback", { method: "POST", body, headers: { origin: "https://kismetodds.com", "content-type": "application/x-www-form-urlencoded" } }));
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "abc", type: "magiclink" });
    expect(res.headers.get("location")).toContain("/login?error=link&next=%2Fbets");   // the mock refuses the hash
  });
});

// The email templates (lib/email/templates.ts) send {{ .SiteURL }}/auth/callback?token_hash=…&type=…&redirect_to={{ .RedirectTo }}:
// the page to go to afterwards is inside redirect_to, the address we asked Supabase to come back to.
describe("a link from the email templates: where it goes afterwards", () => {
  const to = async (query: string) => new URL((await GET(new Request(`https://kismetodds.com/auth/callback?${query}`))).headers.get("location")!);
  it("reads next from redirect_to, as Supabase fills it in", async () => {
    const u = await to("token_hash=abc&type=email&redirect_to=https://kismetodds.com/auth/callback?next=%2Fm%2F123");
    expect(u.pathname).toBe("/auth/confirm");
    expect(u.searchParams.get("type")).toBe("email");
    expect(u.searchParams.get("next")).toBe("/m/123");
  });
  // Jan 1: read as an ordinary parameter the address was decoded once too often, and a page with two parameters lost the second:
  // a bet checked before signing up (/check?m=…&side=1) came back on its other side.
  it("keeps the whole page, with every parameter, as Supabase fills it in", async () => {
    const u = await to("token_hash=abc&type=email&redirect_to=https://kismetodds.com/auth/callback?next=%2Fcheck%3Fm%3D6417673%26side%3D1");
    expect(u.searchParams.get("next")).toBe("/check?m=6417673&side=1");
    const v = await to("token_hash=abc&type=email&redirect_to=https://kismetodds.com/auth/callback?next=%2F%3Fview%3Dflags%26t%3Dsports.nfl%26fav%3D1");
    expect(v.searchParams.get("next")).toBe("/?view=flags&t=sports.nfl&fav=1");
  });
  it("and the same page when the whole address arrives percent-encoded", async () => {
    const u = await to(`token_hash=abc&type=email&redirect_to=${encodeURIComponent("https://kismetodds.com/auth/callback?next=%2Fcheck%3Fm%3D6417673%26side%3D1")}`);
    expect(u.searchParams.get("next")).toBe("/check?m=6417673&side=1");
  });
  it("as written, another site's address is still the default page", async () => {
    for (const r of ["https://evil.test/auth/callback?next=%2Fbets", "https://kismetodds.com.evil.test/?next=/bets", "javascript:alert(1)", "//evil.test/x?next=/bets"]) {
      const u = await to(`token_hash=abc&type=email&redirect_to=${r}`);
      expect(u.origin).toBe("https://kismetodds.com");
      expect(u.searchParams.get("next"), r).toBe("/");
    }
  });
  it("also when the whole address arrives percent-encoded", async () => {
    const u = await to(`token_hash=abc&type=email&redirect_to=${encodeURIComponent("https://kismetodds.com/auth/callback?next=%2Fpricing%3Fstart%3Dpro_yearly")}`);
    expect(u.searchParams.get("next")).toBe("/pricing?start=pro_yearly");
  });
  it("another site's address, a broken one or none: the default page, never off the site", async () => {
    for (const r of ["https://evil.test/auth/callback?next=%2Fbets", "https://kismetodds.com.evil.test/?next=/bets", "javascript:alert(1)", "not a url", ""]) {
      const u = await to(`token_hash=abc&type=email&redirect_to=${encodeURIComponent(r)}`);
      expect(u.origin).toBe("https://kismetodds.com");
      expect(u.searchParams.get("next"), r).toBe("/");
    }
    expect((await to("token_hash=abc&type=email")).searchParams.get("next")).toBe("/");
  });
  it("a next inside redirect_to that points off the site is dropped", async () => {
    for (const n of ["https://evil.test", "//evil.test", "/\\evil.test"]) {
      const u = await to(`token_hash=abc&type=email&redirect_to=${encodeURIComponent(`https://kismetodds.com/auth/callback?next=${encodeURIComponent(n)}`)}`);
      expect(u.searchParams.get("next"), n).toBe("/");
    }
  });
  it("our own next still wins (the admin's sign-in link)", async () => {
    const u = await to("token_hash=abc&type=magiclink&next=/bets&redirect_to=https://kismetodds.com/auth/callback?next=%2Fm%2F123");
    expect(u.searchParams.get("next")).toBe("/bets");
  });
  it("opening the link alone still uses nothing up", async () => {
    verifyOtp.mockClear();
    await to("token_hash=abc&type=email&redirect_to=https://kismetodds.com/auth/callback?next=%2Fbets");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

// Dec 26: with the account service down, a good link got "That link didn't work... your email is confirmed: log in with your password".
// Nothing is wrong with the link then, and the address may not be confirmed.
describe("the account service itself fails while a link is opened", () => {
  const open = async () => {
    const body = new URLSearchParams({ token_hash: "abc", type: "magiclink", next: "/bets" });
    const res = await POST(new Request("https://kismetodds.com/auth/callback", { method: "POST", body, headers: { origin: "https://kismetodds.com", "content-type": "application/x-www-form-urlencoded" } }));
    return res.headers.get("location")!;
  };
  it.each([
    { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" },
    { name: "AuthRetryableFetchError", status: 503, message: "HTTP 503" },
    { name: "AuthApiError", status: 500, message: "Database error" },
  ])("$name $status: says sign-in isn't available right now, and keeps the page to go to", async (error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    verifyOtp.mockResolvedValueOnce({ data: { user: null }, error });
    expect(await open()).toContain("/login?error=unavailable&next=%2Fbets");
  });
  it.each([
    { name: "AuthApiError", status: 403, message: "Email link is invalid or has expired" },
    { name: "AuthPKCEGrantCodeExchangeError", status: 500, message: "opened in another browser" },
    { message: "bad" },
  ])("a link that is really used up or wrong still says so ($name $status)", async (error) => {
    verifyOtp.mockResolvedValueOnce({ data: { user: null }, error });
    expect(await open()).toContain("/login?error=link&next=%2Fbets");
  });
});

// Jan 2: a 429 from the account service is "too many at once", and leaves the link unused. It was reported as a dead link.
describe("a link the account service held back (429) is not called dead", () => {
  const open = async (next: string) => {
    const body = new URLSearchParams({ token_hash: "abc", type: "magiclink", next });
    const res = await POST(new Request("https://kismetodds.com/auth/callback", { method: "POST", body, headers: { origin: "https://kismetodds.com", "content-type": "application/x-www-form-urlencoded" } }));
    return res.headers.get("location")!;
  };
  it("says to wait and tap it again, and keeps the page to go to", async () => {
    verifyOtp.mockResolvedValueOnce({ data: { user: null }, error: { name: "AuthApiError", status: 429, message: "over_request_rate_limit" } } as never);
    const to = await open("/bets");
    expect(to).toContain("/login?error=held&next=%2Fbets");
    expect(to).not.toContain("error=link");
  });
  it("Google's way back (a code, no emailed link) held: the plain 'too many tries', not 'the link in your email'", async () => {
    exchange.mockResolvedValueOnce({ data: { user: null }, error: { name: "AuthApiError", status: 429, message: "over_request_rate_limit" } });
    const res = await GET(new Request("https://kismetodds.com/auth/callback?code=abc&next=/bets"));
    const to = res.headers.get("location")!;
    expect(to).toContain("/login?error=rate&next=%2Fbets");
    expect(to).not.toContain("held");
  });
  it("a held password-reset link carries no page to go to (that page works only right after a link)", async () => {
    verifyOtp.mockResolvedValueOnce({ data: { user: null }, error: { name: "AuthApiError", status: 429, message: "over_request_rate_limit" } } as never);
    expect(new URL(await open("/reset-password")).search).toBe("?error=held");
  });
});

// Jan 1: two endings that said the wrong thing, or nothing
describe("links that did not sign anyone in", () => {
  const post = async (fields: Record<string, string>) => (await POST(new Request("https://kismetodds.com/auth/callback", { method: "POST", body: new URLSearchParams(fields), headers: { origin: "https://kismetodds.com", "content-type": "application/x-www-form-urlencoded" } }))).headers.get("location")!;
  it("a used reset link, opened again by the person it signed in: the set-password page, not Log in (which forwards them to Today unsaid)", async () => {
    signedIn = true;
    expect(new URL(await post({ token_hash: "used", type: "recovery", next: "/reset-password" })).pathname).toBe("/reset-password");
    signedIn = false;
    expect(await post({ token_hash: "used", type: "recovery", next: "/reset-password" })).toContain("/login?error=reset");
  });
  it("a used sign-in link is still 'that link didn't work', signed in or not", async () => {
    signedIn = true;
    expect(await post({ token_hash: "used", type: "magiclink", next: "/bets" })).toContain("/login?error=link&next=%2Fbets");
    signedIn = false;
  });
  it("back from Google with no code (Cancel pressed there): its own words, and the page they were headed for is kept", async () => {
    const to = (await GET(new Request("https://kismetodds.com/auth/callback?next=%2Fpricing&error=access_denied&error_description=x"))).headers.get("location")!;
    expect(to).toContain("/login?error=google-back&next=%2Fpricing");
    const old = (await GET(new Request("https://kismetodds.com/auth/callback?error=access_denied&error_code=otp_expired"))).headers.get("location")!;
    expect(old).toContain("/login?error=link");   // an expired change-of-email link, not Google
    const bare = (await GET(new Request("https://kismetodds.com/auth/callback"))).headers.get("location")!;
    expect(bare).toContain("/login?error=link");
  });
});

