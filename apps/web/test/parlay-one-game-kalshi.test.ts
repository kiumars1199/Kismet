// Kalshi splits one game over several events too, a winner, a spread, a total (Dec 28): "Add to parlay" on a bet's own page took "Colts to win" and
// "Over 44.5 points" of the same game, chances multiplied as if one said nothing about the other. The Parlay page refused them.
import { describe, expect, it } from "vitest";
import { combo, kalshiGameCode, legProblem } from "@/lib/combos";
import { gameOf } from "@/lib/kalshiGame";
import { kalshiGameKey } from "@/lib/data/parlayBets";
import { sameGameReason } from "@/lib/parlay";

const NOW = 1_795_000_000;
const leg = (event: string, niche = "nfl") => ({
  market_id: `kalshi:${event}-X`, event_id: `kalshi:${event}`, event: event, question: "Q?", niche, url: "https://kalshi.com/markets/x", ask: 0.5, fee: 0, q: 0.5, q_low: 0.5,
});
const win = leg("KXNFLGAME-26DEC28INDHOU"), total = leg("KXNFLTOTAL-26DEC28INDHOU"), spread = leg("KXNFLSPREAD-26DEC28INDHOU");

describe("one bet per Kalshi game", () => {
  it("the winner, the total and the spread of one game don't go together", () => {
    expect(legProblem(total, [win], NOW)).toMatch(/already has a bet from this event/);
    expect(legProblem(spread, [total], NOW)).toMatch(/already has a bet from this event/);
    expect(combo([win, total]).same_event).toEqual([win.event, total.event]);
  });
  it("another game, another day, or the same cities in another sport do", () => {
    for (const other of [leg("KXNFLGAME-26DEC28KCDEN"), leg("KXNFLTOTAL-27JAN04INDHOU"), leg("KXNBAGAME-26DEC28INDHOU", "nba")]) {
      expect(legProblem(other, [win], NOW)).toBeNull();
      expect(combo([win, other]).same_event).toEqual([]);
    }
  });
  it("bets that only share a closing day are not one game, here or on the Parlay page", () => {
    const btc = leg("KXBTC-26DEC28", "crypto"), snow = leg("KXHIGHNY-26DEC28", "weather"), hour = leg("KXBTCD-26DEC2817", "crypto"), eth = leg("KXETHD-26DEC2817", "crypto");
    expect(legProblem(snow, [btc], NOW)).toBeNull();
    expect(legProblem(eth, [hour], NOW)).toBeNull();
    expect(sameGameReason(snow, [btc])).toBeNull();
    expect(sameGameReason(total, [win])).toMatch(/already have a bet from this game/);
  });
  it("two cities' highs on one day are two events in the parlay checker and in the lists; a game's bets are one", () => {
    const ny = { event_id: "kalshi:KXHIGHNY-26DEC28", niche: "weather", kalshi_ticker: "KXHIGHNY-26DEC28-T40", id: "a" };
    const chi = { event_id: "kalshi:KXHIGHCHI-26DEC28", niche: "weather", kalshi_ticker: "KXHIGHCHI-26DEC28-T30", id: "b" };
    expect(kalshiGameKey(ny)).not.toBe(kalshiGameKey(chi));
    expect(gameOf(ny)).not.toBe(gameOf(chi));
    expect(kalshiGameKey(win)).toBe(kalshiGameKey(total));
    expect(gameOf({ ...ny, kalshi_ticker: "KXNFLGAME-26DEC28INDHOU-IND" })).toBe(gameOf({ ...chi, kalshi_ticker: "KXNFLTOTAL-26DEC28INDHOU-44" }));
  });
  it("reads a start time before the teams", () => {
    expect(kalshiGameCode("kalshi:KXMLBGAME-26APR011905NYYBOS")).toBe("26APR011905NYYBOS");
    expect(kalshiGameCode("kalshi:KXBTCD-26DEC2817")).toBeNull();
    expect(kalshiGameCode("12345")).toBeNull();
  });
});
