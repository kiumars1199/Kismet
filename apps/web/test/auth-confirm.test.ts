import { describe, expect, it, vi } from "vitest";

const verifyOtp = vi.fn(async () => ({ data: { user: null }, error: { message: "bad" } }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  authEnabled: () => true,
  supabaseServer: async () => ({ auth: { verifyOtp, exchangeCodeForSession: vi.fn() } }),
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
