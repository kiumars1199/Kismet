// Dec 30: "5x", "3x+" and "nba 5x" on Today said "Pays ~5x" over every bet there was, the first one paying 1.55x. The payout typed was read, then lost
// to the 1.1x every paid list starts at and to the three ranges Free's list is made of.
import { expect, it, vi } from "vitest";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const row = (id: string, ask: number, topic = "sports.nba"): Tuple => [`KXNBAGAME-26DEC22${id}-A`, `${id} to win`, id, topic, "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + 36000] as unknown as Tuple;
// a bet's two sides both count: 90 is 1.1x or about 8x, 62 is 1.6x or about 2.5x
const rows = [row("AAA", 90), row("BBB", 80), row("CCC", 62), row("DDD", 60, "sports.nfl")];
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows, fetchedAt: SCAN }) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { getStore } = await import("@/lib/data/store");
const { freeView } = await import("@/lib/data/gate");
const { defaultState } = await import("@/lib/filters/state");
const { rangePays } = await import("@/lib/betFigures");

const today = async (plan: "pro" | "free", q: string, more = {}) => {
  const s = await getStore(), b = (await kalshiListBody(plan === "free" ? freeView(s) : s, { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", sort: { key: "win_prob", dir: "desc" }, q, ...more }, plan, "u:1"))!;
  return { pays: b.rows.map((r) => rangePays(r.market as never, r.side as never)!), note: b.search?.relaxed, chips: b.search?.chips.map((c) => c.label), total: b.total };
};

for (const plan of ["pro", "free"] as const) {
  it.each([["5x", 4.35, 5.75], ["4x+", 4, Infinity], ["under 1.5x", 1.1, 1.5], ["nba 2-3x", 2, 3]])(`${plan}: "%s" lists only bets that pay that`, async (q, lo, hi) => {
    const r = await today(plan, q);
    expect(r.pays.length).toBeGreaterThan(0);
    expect(r.pays.every((p) => p >= lo && p < hi)).toBe(true);
    expect(r.note).toBeUndefined();
    expect(r.total).toBeGreaterThanOrEqual(r.pays.length);
  });
  it(`${plan}: nothing pays that: the nearest, else the rest of the search, and it says so`, async () => {
    const near = await today(plan, "nfl 3x");
    expect(near.pays.length).toBe(1);
    expect(near.pays[0]).toBeLessThan(2.61);
    expect(near.note).toMatch(/^No bets match all of NFL · Pays ~3x right now\. Showing NFL · Pays 1\.83–4\.49x instead/);
    const any = await today(plan, "nfl 50x");
    expect(any.pays.length).toBe(1);
    expect(any.note).toMatch(/Showing NFL instead/);
    expect((await today(plan, "nfl under 1.05x")).pays).toHaveLength(1);
    expect(any.chips).toEqual(["NFL", "Pays ~50x"]);
  });
}
it("a range picked on the page wins over the one typed", async () => {
  expect((await today("pro", "5x", { pays_min: 1.5, pays_max: 3 })).pays.every((p) => p >= 1.5 && p < 3)).toBe(true);
});
it("no payout typed: as before", async () => { expect((await today("pro", "nba")).pays).toHaveLength(3); });
