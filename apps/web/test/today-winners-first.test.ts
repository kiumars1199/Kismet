// Dec 29: with a real evening's Kalshi bets, the first 24 cards on Today were all spreads, totals and players at the range's edge ("Indiana not to
// win by 25 or more points", 90%). Who wins each game comes first now, highest chance first; the rest follow in the same order as before.
import { describe, expect, it } from "vitest";
import { homeOrder, winnersFirstOn, type Row } from "@/lib/filters/apply";
import { defaultState, type FilterState } from "@/lib/filters/state";
import { isKalshiWinner } from "@/lib/kalshiGame";

const bet = (ticker: string | undefined, ask: number, category = "sports", niche = "nba") => ({
  market: { id: ticker ?? "poly", kalshi_ticker: ticker, category, niche, closes_at: 2e9, hours_to_close: 5, sides: [] },
  side: { ask, win_prob: ask, win_prob_low: ask, pays: 1 / ask, side_index: 0 },
}) as unknown as Row;
const home: FilterState = { ...defaultState(), view: "flags", strict_tier: true, sort: { key: "win_prob", dir: "desc" } };
const order = (f: FilterState, rows: Row[]) => [...rows].sort(homeOrder(f, false)).map((r) => r.market.id);

const SPREAD = "KXNBASPREAD-26DEC30INDLAC-IND25", PLAYER = "KXNBAPTS-26DEC30CHIATL-CHIJGIDDEY3-20";
const PHI = "KXNBAGAME-26DEC30PHISAC-PHI", MIA = "KXNBAGAME-26DEC30MIADAL-MIA", BTC = "KXBTCD-26DEC3017-T80000";
const rows = [bet(BTC, 0.9, "crypto", "bitcoin"), bet(SPREAD, 0.9), bet(MIA, 0.7), bet(PLAYER, 0.89), bet(PHI, 0.76)];

describe("Today lists who wins each game first", () => {
  it("winners, then the other sports bets, then the rest, each highest chance first", () =>
    expect(order(home, rows)).toEqual([PHI, MIA, SPREAD, PLAYER, BTC]));
  it("also with a sport picked", () => {
    const f = { ...home, topics: ["sports.nba"] };
    expect(winnersFirstOn(f)).toBe(true);
    expect(order(f, rows.slice(1))).toEqual([PHI, MIA, SPREAD, PLAYER]);
  });
  it("not in a search, nor sorted by payout", () => {
    expect(winnersFirstOn({ ...home, q: "indiana" })).toBe(false);
    expect(winnersFirstOn({ ...home, sort: { key: "pays", dir: "desc" } })).toBe(false);
    expect(winnersFirstOn({ ...home, view: "markets" })).toBe(false);
  });
});

describe("a bet on who wins", () => {
  it.each([["KXNBAGAME-26DEC30PHISAC-PHI", "nba", true], ["KXDARTSMATCH-26DEC30LITDEK-LIT", "other", true], ["KXUFCFIGHT-27JAN10AB-A", "ufc", true],
    ["KXNBASPREAD-26DEC30PHISAC-PHI5", "nba", false], ["KXNBATOTAL-26DEC30PHISAC-220", "nba", false], ["KXCS2GAME-26DEC30AB-A", "esports", false],
    [undefined, "nba", false]])("%s: %s, %s", (t, niche, is) => expect(isKalshiWinner({ kalshi_ticker: t as string, niche: niche as string }, { side_index: 0 })).toBe(is));
  it("not a draw or a team not to win, but the other team's win said that way counts", () => {
    const epl = { kalshi_ticker: "KXEPLGAME-26DEC30ARSIPS-IPS", niche: "soccer" }, tie = { ...epl, kalshi_ticker: "KXEPLGAME-26DEC30ARSIPS-TIE" };
    expect(isKalshiWinner(epl, { side_index: 0 })).toBe(true);
    expect(isKalshiWinner(epl, { side_index: 1 })).toBe(false);
    expect(isKalshiWinner(tie, { side_index: 0 })).toBe(false);
    expect(isKalshiWinner({ kalshi_ticker: PHI, niche: "nba" }, { side_index: 1, twin: "Sacramento" })).toBe(true);
  });
});
