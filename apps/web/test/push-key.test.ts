// GET /api/push/subscribe answers signed-out callers with the public key only, and null when the server has no key pair.
import { afterEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/auth/server", () => ({ authEnabled: () => auth.on, adminEnabled: () => false, getMe: async () => ({ tier: "free" }), supabaseAdmin: () => null }));
vi.mock("@/lib/repo/server", () => ({ readBody: async () => null, withUser: async () => Response.json({ error: "Sign in first" }, { status: 401 }) }));
import { signedOutAccess } from "@/lib/auth/public-paths";
import { DELETE, GET, POST } from "@/app/api/push/subscribe/route";

const keys = (priv: string) => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub-test");
  vi.stubEnv("VAPID_PRIVATE_KEY", priv);
  vi.stubEnv("VAPID_SUBJECT", "https://example.test");
};
afterEach(() => { vi.unstubAllEnvs(); auth.on = true; });

describe("GET /api/push/subscribe", () => {
  it("gives the public key, and nothing else, without signing in", async () => {
    keys("priv-test");
    const res = GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ publicKey: "pub-test" });
  });
  it("the sign-in wall lets it through, and nothing else under /api/push", () => {
    expect(signedOutAccess("/api/push/subscribe")).toBe("public");
    expect(signedOutAccess("/api/push")).toBe("api401");
    expect(signedOutAccess("/api/push/other")).toBe("api401");
  });
  it("with half a pair set it uses its own, from UNSUBSCRIBE_SECRET, and never gives the secret or the private key", async () => {
    keys("");
    vi.stubEnv("UNSUBSCRIBE_SECRET", "s".repeat(64));
    const { publicKey, ...rest } = await GET().json() as { publicKey: string };
    expect(rest).toEqual({});
    expect(Buffer.from(publicKey, "base64url")).toHaveLength(65);   // an uncompressed P-256 point
  });
  it("is null with no pair and no secret", async () => {
    keys("");
    vi.stubEnv("UNSUBSCRIBE_SECRET", "");
    expect(await GET().json()).toEqual({ publicKey: null });
  });
  it("is 404 with accounts off", () => {
    auth.on = false;
    expect(GET().status).toBe(404);
  });
  it("saving or removing a device still needs a signed-in user", async () => {
    const req = (method: string) => new Request("https://example.test/api/push/subscribe", { method });
    expect((await POST(req("POST"))).status).toBe(401);
    expect((await DELETE(req("DELETE"))).status).toBe(401);
  });
});
