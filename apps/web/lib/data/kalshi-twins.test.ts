// Dec 22: every two-team Kalshi game is two markets, so its winner was listed twice ("Louisiana Tech to beat Jackson St." beside
// "Jackson St. not to win"). The list shows the bet once, at the cheaper of the two prices.
import { describe, expect, it } from "vitest";
import { bestBetsQuery } from "@/lib/data/counts";
import { apply } from "@/lib/filters/apply";
import { indexFromKalshi } from "./kalshi-index";
import { buildKalshiHomeStore, buildKalshiHomeStoreAsync } from "./kalshi-home";
import { getStore } from "./store";

type Ix = ReturnType<typeof indexFromKalshi>;
const NOW = 1795111601;
/** One team's market: Yes bought at `ask` percent; No costs 100 - `bid`. */
const team = (series: string, game: string, name: string, bid: number, ask: number, topic = "sports.nba", q = "Jackson St. vs Louisiana Tech") =>
  [`${series}-${game}-${name.slice(0, 3).toUpperCase()}`, q, name, topic, series, bid, ask, ask, 1000, NOW + 8 * 3600];
const list = async (...rows: unknown[][]) => {
  const ix = { rows, fetchedAt: NOW } as unknown as Ix, base = await getStore();
  const [a, b] = [buildKalshiHomeStore(ix, base), await buildKalshiHomeStoreAsync(ix, base)].map((store) => {
    const p = apply(store, bestBetsQuery({ strict_tier: true, pays_min: 1.1, pays_max: 1.5, page_size: 50 }));
    return { total: p.total, pays: p.facets.pays.any, bets: p.rows.map((r) => `${r.side.outcome} ${r.side.ask}`), more: p.rows.map((r) => r.moreInEvent) };
  });
  expect(b).toEqual(a);   // both builds agree
  return a!;
};

describe("a two-team game's winner", () => {
  it("is one bet: the plain Yes on a tie, and it isn't counted as another bet of the game", async () => {
    const r = await list(team("KXNBAGAME", "26DEC22AABB", "Louisiana Tech", 79, 80), team("KXNBAGAME", "26DEC22AABB", "Jackson St.", 20, 21));
    expect(r.bets).toEqual(["Louisiana Tech 0.8"]);
    expect(r.total).toBe(1);
    expect(r.more).toEqual([0]);
  });
  it("shows the cheaper of the two when the prices differ", async () => {
    const r = await list(team("KXNBAGAME", "26DEC22AABB", "Louisiana Tech", 79, 82), team("KXNBAGAME", "26DEC22AABB", "Jackson St.", 20, 21));
    expect(r.bets).toEqual(["Not Jackson St. 0.8"]);
  });
  it("two games stay two bets", async () => {
    const r = await list(team("KXNBAGAME", "26DEC22AABB", "Louisiana Tech", 79, 80), team("KXNBAGAME", "26DEC22AABB", "Jackson St.", 20, 21),
      team("KXNBAGAME", "26DEC22CCDD", "Denver", 74, 75, "sports.nba", "Denver at Utah"), team("KXNBAGAME", "26DEC22CCDD", "Utah", 25, 26, "sports.nba", "Denver at Utah"));
    expect(r.total).toBe(2);
  });
  it("never when a draw is possible: soccer, or prices that disagree", async () => {
    expect((await list(team("KXEPLGAME", "26DEC22AABB", "Arsenal", 79, 80, "sports.soccer.epl"), team("KXEPLGAME", "26DEC22AABB", "Fulham", 20, 21, "sports.soccer.epl"))).total).toBe(2);
    expect((await list(team("KXCRICKETGAME", "26DEC22AABB", "India", 69, 70), team("KXCRICKETGAME", "26DEC22AABB", "England", 10, 12))).total).toBe(2);
  });
});
