// Dec 29, that day's real bets: "kings" began with cricket's Canterbury Kings (and a player called Kingston) on Today, Check a bet and Parlay, "thunder" with
// Sydney Thunder, and "wild" with college Wildcats. The NBA, NFL, NHL or MLB team of that name comes first.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { indexFromFile, searchKalshi, type indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome, buildKalshiHomeStore } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { defaultState } = await import("@/lib/filters/state");
const { kalshiWordHits } = await import("@/lib/check/kalshi-find");
const { searchParlayBets } = await import("@/lib/data/parlaySearch");

// the cricket and college games are sooner and more traded
const row = (ticker: string, title: string, label: string, ask: number, topic: string, start: number, vol: number): Tuple => [ticker, title, label, topic, ticker.split("-")[0], ask - 1, ask, ask, vol, SCAN + start + 9000, SCAN + start] as unknown as Tuple;
const game = (series: string, a: [string, string], b: [string, string], topic: string, start: number, vol: number) => {
  const g = `${a[1]} vs ${b[1]}`, e = `${series}-26DEC22${a[0]}${b[0]}`;
  return [row(`${e}-${a[0]}`, g, a[1], 55, topic, start, vol), row(`${e}-${b[0]}`, g, b[1], 47, topic, start, vol)];
};
beforeEach(() => {
  state.rows = [
    ...game("KXT20MATCH", ["CK", "Canterbury Kings"], ["AA", "Auckland Aces"], "sports.cricket", 20_000, 9000),
    ...game("KXT20MATCH", ["PS", "Perth Scorchers"], ["ST", "Sydney Thunder"], "sports.cricket", 21_000, 9000),
    ...game("KXNCAAMBGAME", ["FDU", "FDU"], ["VILL", "Villanova"], "sports.ncaab", 22_000, 9000),
    row("KXNBAPTS-26DEC22CHIATL-CHIKFLEMINGS1-10", "Chicago vs Atlanta: Points", "Kingston Flemings: 10+", 60, "sports.nba", 23_000, 9000),
    ...game("KXNBAGAME", ["PHI", "Philadelphia"], ["SAC", "Sacramento"], "sports.nba", 30_000, 100),
    ...game("KXNBAGAME", ["MIL", "Milwaukee"], ["OKC", "Oklahoma City"], "sports.nba", 31_000, 100),
    ...game("KXNHLGAME", ["MIN", "Minnesota"], ["PIT", "Pittsburgh"], "sports.nhl", 32_000, 100),
  ];
  _resetKalshiHome();
});

describe("a nickname finds its own team first", () => {
  it.each([["kings", "Philadelphia vs Sacramento"], ["thunder", "Milwaukee vs Oklahoma City"], ["wild", "Minnesota vs Pittsburgh"]])("%s", async (q, game) => {
    const base = await getStore(), ix = indexFromFile({ meta: { fetched_at: SCAN }, rows: state.rows } as never), ks = buildKalshiHomeStore(ix, base);
    const today = (await kalshiListBody(base, { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", q }, "pro", "s"))!;
    expect(today.rows[0]!.market.question, "Today").toBe(game);
    expect(searchKalshi(ix, { q, page: 1, page_size: 50 }, SCAN).rows[0]!.title, "All bets").toBe(game);
    expect(ks.byId.get(kalshiWordHits(ks, q)[0]!.id)!.question, "Check a bet").toBe(game);
    expect(searchParlayBets(base, q, ks)[0]!.leg.event, "Parlay").toBe(game);
  });
  it("the other team by its full name is still first", async () => {
    const base = await getStore(), ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: SCAN }, rows: state.rows } as never), base);
    expect(kalshiWordHits(ks, "canterbury kings")[0]!.question).toBe("Canterbury Kings to beat Auckland Aces");
    expect(kalshiWordHits(ks, "villanova wildcats")[0]!.question).toMatch(/Villanova/);
  });
});
