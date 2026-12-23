// Dec 23: a shared Kalshi bet link took 4.7 s on a fresh server to send a signed-out visitor to sign up: the title loaded all the bet data first.
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ user: null as { id: string } | null, store: vi.fn(async () => { throw new Error("no data in this test"); }) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), authEnabled: () => true, getUser: async () => h.user, getMe: async () => ({ user: h.user, tier: "free", beta: false }) }));
vi.mock("@/lib/beta", async (orig) => ({ ...(await orig<object>()), canBeta: () => true }));
vi.mock("@/lib/data/respond", async (orig) => ({ ...(await orig<object>()), pageStore: h.store }));
vi.mock("@/lib/data/kalshi-home", async (orig) => ({ ...(await orig<object>()), preloadKalshi: () => {} }));

const props = { params: Promise.resolve({ id: "kalshi%3AKXTEST-1" }), searchParams: Promise.resolve({ side: "1" }) };
afterEach(() => { h.user = null; h.store.mockClear(); });

describe("a shared Kalshi bet link", () => {
  it("signed out: goes to sign up, with the bet and its side kept, without loading the bet data", async () => {
    const { default: Page, generateMetadata } = await import("@/app/m/[id]/page");
    expect(await generateMetadata(props)).toEqual({ title: "Kalshi bet", robots: { index: false } });
    await expect(Page(props)).rejects.toThrow(`redirect /signup?next=${encodeURIComponent("/m/kalshi%3AKXTEST-1?side=1")}`);
    expect(h.store).not.toHaveBeenCalled();
  });
  it("signed in: the bet is still read", async () => {
    h.user = { id: "u1" };
    const { generateMetadata } = await import("@/app/m/[id]/page");
    await generateMetadata(props);
    expect(h.store).toHaveBeenCalled();
  });
});
