// Audit round 2 (Dec 12): the event and market API routes count Free / signed-out callers against the hourly distinct-row budget,
// like the lists and the /m, /event pages. Before, only the per-minute rate limit held them (36,000 rows an hour vs 1,500).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tier } from "@/lib/entitlements";

const h = vi.hoisted(() => ({ tier: "free" as Tier }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  getMe: async () => ({ user: null, tier: h.tier }), getTier: async () => h.tier, authEnabled: () => false, getUser: async () => null,
}));
vi.mock("botid/server", () => ({ checkBotId: async () => ({ isBot: false, isVerifiedBot: false }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

const { memoryLimiter, rowBudget, setLimiter, FREE_ROWS_PER_HOUR } = await import("@/lib/abuse");
const { getStore } = await import("@/lib/data/store");
const events = await import("@/app/api/events/[id]/route");
const bySlug = await import("@/app/api/events/by-slug/[slug]/route");
const markets = await import("@/app/api/markets/[id]/route");

const fill = () => rowBudget(new Request("http://x/"), null, Array.from({ length: FREE_ROWS_PER_HOUR }, (_, i) => `fill-${i}`));

beforeEach(() => { setLimiter(memoryLimiter()); h.tier = "free"; });

describe("API row budget (audit round 2)", () => {
  it("Free: past the hourly budget, the event, event-by-slug and market routes answer 429", async () => {
    const s = await getStore();
    const m = s.markets.find((x) => x.slug && s.bySlug.get(x.slug.toLowerCase()))!;
    expect((await events.GET(new Request("http://x/api/events/e"), { params: Promise.resolve({ id: m.event_id }) })).status).toBe(200);   // under budget
    setLimiter(memoryLimiter());
    expect(await fill()).toBeNull();
    expect((await events.GET(new Request("http://x/api/events/e"), { params: Promise.resolve({ id: s.markets[5]!.event_id }) })).status).toBe(429);
    const slug = await bySlug.GET(new Request(`http://x/api/events/by-slug/${m.slug}`), { params: Promise.resolve({ slug: m.slug! }) });
    expect(slug.status).toBe(429);
    expect(slug.headers.get("access-control-allow-origin")).not.toBeNull();   // CORS kept, so the extension can read the 429
    expect((await markets.GET(new Request("http://x/api/markets/m"), { params: Promise.resolve({ id: s.markets[7]!.id }) })).status).toBe(429);
  });
  it("paid tiers have no row budget", async () => {
    const s = await getStore();
    expect(await fill()).toBeNull();
    h.tier = "pro";
    expect((await markets.GET(new Request("http://x/api/markets/m"), { params: Promise.resolve({ id: s.markets[7]!.id }) })).status).toBe(200);
  });
});
