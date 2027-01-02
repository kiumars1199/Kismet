// Every way back to Log in from "Continue with Google" keeps the page the person was headed for (Jan 1): "too many tries" and "Google
// didn't start" dropped it, so the sign-in that followed, by any method, ended on Today.
import { afterEach, describe, expect, it, vi } from "vitest";

const limited = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/abuse", () => ({ clientKey: () => "ip", rateLimit: async () => (limited.on ? new Response(null, { status: 429 }) : null) }));
vi.mock("@/lib/auth/terms", () => ({ rememberTerms: async () => {} }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  authEnabled: () => true,
  sameOrigin: () => true,
  supabaseServer: async () => ({ auth: { signInWithOAuth: async () => ({ data: { url: null }, error: { message: "no" } }) } }),
}));
const { POST } = await import("@/app/api/auth/google/route");

const go = async (fields: Record<string, string>) =>
  (await POST(new Request("https://kismetodds.com/api/auth/google", { method: "POST", body: new URLSearchParams(fields), headers: { "content-type": "application/x-www-form-urlencoded" } }))).headers.get("location")!;
afterEach(() => { limited.on = false; vi.unstubAllEnvs(); });

describe("Continue with Google, sent back to Log in", () => {
  it("not switched on: the page is kept", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "");
    expect(await go({ next: "/pricing?start=pro_yearly", accept: "on" })).toBe("https://kismetodds.com/login?error=google&next=%2Fpricing%3Fstart%3Dpro_yearly");
  });
  it("too many tries, the box not ticked, Google refusing to start: kept each time", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "1");
    expect(await go({ next: "/check?m=1&side=1" })).toBe("https://kismetodds.com/login?error=terms&next=%2Fcheck%3Fm%3D1%26side%3D1");
    expect(await go({ next: "/check?m=1&side=1", accept: "on" })).toBe("https://kismetodds.com/login?error=google&next=%2Fcheck%3Fm%3D1%26side%3D1");
    limited.on = true;
    expect(await go({ next: "/pricing", accept: "on" })).toBe("https://kismetodds.com/login?error=rate&next=%2Fpricing");
  });
  it("no page asked for, or another site's address: plain Log in", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "1");
    expect(await go({})).toBe("https://kismetodds.com/login?error=terms");
    expect(await go({ next: "//evil.test/x" })).toBe("https://kismetodds.com/login?error=terms");
  });
});

// Jan 1: started from "Create your free account", every refusal landed on Log in, whose password form answers a new address with
// "Wrong email or password."
describe("Continue with Google, started from Sign up", () => {
  it("goes back to Sign up, with the page kept", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "1");
    expect(await go({ from: "signup", next: "/pricing" })).toBe("https://kismetodds.com/signup?error=terms&next=%2Fpricing");
    expect(await go({ from: "signup", accept: "on" })).toBe("https://kismetodds.com/signup?error=google");
    limited.on = true;
    expect(await go({ from: "signup", next: "/check", accept: "on" })).toBe("https://kismetodds.com/signup?error=rate&next=%2Fcheck");
  });
  it("only our two pages: anything else in `from` is Log in", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "1");
    for (const from of ["login", "", "//evil.test", "admin", "signup/../admin"]) expect(await go({ from, accept: "on" }), from).toBe("https://kismetodds.com/login?error=google");
  });
});
