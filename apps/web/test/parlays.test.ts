// Built parlays (owner, Dec 1 2026): lib/data/parlays.ts and GET /api/parlays.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tier } from "@/lib/entitlements";

const h = vi.hoisted(() => ({ tier: "free" as Tier }));
vi.mock("@/lib/auth/server", () => ({
  COOKIE_OPTIONS: { httpOnly: true, sameSite: "lax", path: "/" },
  getMe: async () => ({ user: null, tier: h.tier, status: null, current_period_end: null, cancel_at_period_end: false }),
  getTier: async () => h.tier,
  supabaseServer: async () => { throw new Error("signed-out tests only"); },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

const { GET } = await import("@/app/api/parlays/route");
const { buildParlays, gameKey, PARLAYS } = await import("@/lib/data/parlays");
const { getStore } = await import("@/lib/data/store");
const { defaultState } = await import("@/lib/filters/state");
const { rangeLabel } = await import("@/components/screener/Parlays");
import type { ParlaysResponse } from "@/lib/data/parlays";

const flags = (o: object) => ({ ...defaultState(), view: "flags" as const, ...o });

describe("buildParlays", () => {
  it("nothing without a payout range", async () => {
    expect(buildParlays(await getStore(), flags({}))).toEqual([]);
  });

  for (const [lo, hi] of [[2, 3], [3, 5]] as const) {
    it(`${lo}–${hi}x: up to ${PARLAYS} parlays of 2–3 different games that pay inside the range`, async () => {
      const store = await getStore();
      const ps = buildParlays(store, flags({ pays_min: lo, pays_max: hi }));
      expect(ps.length).toBeGreaterThan(0);
      expect(ps.length).toBeLessThanOrEqual(PARLAYS);
      for (const p of ps) {
        expect(p.legs).toBeGreaterThanOrEqual(2);
        expect(p.legs).toBeLessThanOrEqual(3);
        expect(p.pays).toBeGreaterThanOrEqual(lo);
        expect(p.pays).toBeLessThan(hi);
        const product = p.items.reduce((a, l) => a / (l.ask + l.fee), 1);
        expect(p.pays).toBeCloseTo(product, 6);   // the legs' payouts multiply to the parlay's
        const games = p.items.map((l) => gameKey(store.byId.get(l.market_id)!));
        expect(new Set(games).size).toBe(p.legs);   // one leg per game
      }
    });
  }

  it("best bets first: a parlay of best bets ranks above one with fair-priced games", async () => {
    const ps = buildParlays(await getStore(), flags({ pays_min: 2, pays_max: 3 }));
    const share = ps.map((p) => p.items.filter((l) => l.value).length / p.legs);
    expect(share[0]).toBe(Math.max(...share));
  });

  it("keeps the user's filters: a sport filter keeps every leg in that sport", async () => {
    const store = await getStore();
    const ps = buildParlays(store, flags({ pays_min: 2, pays_max: 3, categories: ["sports"] }));
    for (const p of ps) for (const l of p.items) expect(store.byId.get(l.market_id)!.category).toBe("sports");
  });
});

describe("gameKey: one match split over several Polymarket events is one game", () => {
  it("reads the league-teams-date stem", () => {
    expect(gameKey({ slug: "epl-cov-ips-2026-12-01-more-markets", event_id: "1" })).toBe(gameKey({ slug: "epl-cov-ips-2026-12-01", event_id: "2" }));
    expect(gameKey({ slug: "will-it-rain", event_id: "9" })).toBe("e:9");
  });
});

describe("GET /api/parlays", () => {
  beforeEach(() => { h.tier = "free"; });
  const get = async (q: string) => (await GET(new Request(`http://test/api/parlays${q}`))).json() as Promise<ParlaysResponse>;

  it("Free: locked (an upgrade card), no legs", async () => {
    expect(await get("?x0=2&x1=3")).toEqual({ parlays: [], locked: true });
  });

  it("Pro and Premium: the parlays for the URL's filters", async () => {
    for (const t of ["pro", "premium"] as const) {
      h.tier = t;
      const b = await get("?x0=2&x1=3");
      expect(b.locked).toBeUndefined();
      expect(b.parlays.length).toBeGreaterThan(0);
    }
  });
});

it("rangeLabel names the range the way the filter bar does", () => {
  expect(rangeLabel(2, 3)).toBe("2–3x");
  expect(rangeLabel(5)).toBe("5x+");
  expect(rangeLabel(undefined, 1.5)).toBe("under 1.5x");
});
