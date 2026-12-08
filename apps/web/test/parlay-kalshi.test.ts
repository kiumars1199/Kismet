// Marc, Dec 8: Kalshi is the main platform, so the Parlay page lists today's Kalshi games (one bet per game), with Polymarket's only as a fallback.
import { describe, expect, it } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { kalshiGameKey, kalshiParlayBets, parlayBets } from "@/lib/data/parlayBets";
import { buildStore } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const SCAN = 1795111601;
type Tuple = KalshiIndexFile["rows"][number];
const row = (ticker: string, title: string, sub: string, topic: string, bid: number, ask: number, start: number | null, close = SCAN + 14 * 86_400): Tuple =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, bid, ask, ask, 5000, close, start] as Tuple;

const emptyBase = () => {
  const meta = { instance: "kismet", platform: "polymarket", scanned_at: SCAN, model_half_life_days: null, markets_scanned: 0, flags: 0, tiers: { best: 0, edge: 0 }, rule: "" } as never;
  return buildStore({ markets: { meta, markets: [] }, flags: { meta, flags: [] }, model: {} as never, backtest: {} as never });
};
const ks = (rows: Tuple[]) => buildKalshiHomeStore({ fetchedAt: SCAN, rows } as never, emptyBase(), undefined);

describe("Parlay lists today's Kalshi games", () => {
  const rows = [
    row("KXUCLGAME-26DEC08ARSBAY-ARS", "Arsenal vs Bayern", "Arsenal", "sports.soccer", 55, 57, SCAN + 5 * 3600),
    row("KXUCLGAME-26DEC08ARSBAY-BAY", "Arsenal vs Bayern", "Bayern", "sports.soccer", 22, 24, SCAN + 5 * 3600),
    row("KXUCLTOTAL-26DEC08ARSBAY-2", "Arsenal vs Bayern: Total Goals", "Over 2.5 goals", "sports.soccer", 60, 62, SCAN + 5 * 3600),
    row("KXNBAGAME-26DEC08SACDEN-DEN", "Sacramento at Denver", "Denver", "sports.nba", 70, 72, SCAN + 8 * 3600),
    row("KXNBAGAME-26DEC10LALBOS-BOS", "Los Angeles L at Boston", "Boston", "sports.nba", 60, 62, SCAN + 3 * 86_400),   // in 3 days
    row("KXNBAGAME-26DEC08NYKMIA-MIA", "New York at Miami", "Miami", "sports.nba", 50, 52, null),   // start unknown: settlement deadline
  ];
  const bets = kalshiParlayBets(ks(rows), SCAN);

  it("one bet per game, across a game's winner and total markets", () => {
    expect(bets.map((b) => b.game).sort()).toEqual([kalshiGameKey({ event_id: "kalshi:KXNBAGAME-26DEC08SACDEN", niche: "nba" }), kalshiGameKey({ event_id: "kalshi:KXUCLGAME-26DEC08ARSBAY", niche: "soccer" })].sort());
  });
  it("each is a Kalshi leg with Kalshi's own title", () => {
    for (const b of bets) { expect(b.kalshi).toBe(true); expect(b.leg.kalshi_ticker).toBeTruthy(); expect(b.title).not.toMatch(/^Not /); }
  });
  it("games later than a day, and started games, are left out", () => {
    expect(kalshiParlayBets(ks(rows), SCAN + 6 * 3600).map((b) => b.sport)).toEqual(["NBA"]);
  });
  it("Kalshi games replace the Polymarket list; with none, Polymarket's stays", () => {
    expect(parlayBets(emptyBase(), undefined, ks(rows)).length).toBe(2);
    expect(parlayBets(emptyBase(), undefined, undefined)).toEqual([]);
    expect(parlayBets(emptyBase(), undefined, ks(rows.slice(0, 1)))).toEqual([]);   // one Kalshi game is no parlay: Polymarket's list (empty here)
  });
});
