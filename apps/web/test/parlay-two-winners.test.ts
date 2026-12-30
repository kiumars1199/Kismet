// Dec 30: San Francisco and Buffalo both to win the Super Bowl read "Chance all win 6%, $10 pays $155.54". Only one team can win it.
import { expect, it } from "vitest";
import { twoWinners } from "@/lib/check/onlyOneWins";

const leg = (ticker: string, side: 0 | 1, event: string) => ({ marketId: `kalshi:${ticker}`, side, event });
const sf = leg("KXSB-27-SF", 0, "Pro Football Champion"), buf = leg("KXSB-27-BUF", 0, "Pro Football Champion");

it.each([
  ["two champions", [sf, buf], "Pro Football Champion"],
  ["two champions with another bet between", [sf, leg("KXNFLMVP-27-BPUR", 0, "MVP Winner?"), buf], "Pro Football Champion"],
  ["both teams of a game", [leg("KXNFLGAME-27JAN03PHISF-PHI", 0, "Philadelphia vs San Francisco"), leg("KXNFLGAME-27JAN03PHISF-SF", 0, "Philadelphia vs San Francisco")], "Philadelphia vs San Francisco"],
  ["a team and the draw", [leg("KXLALIGAGAME-27JAN02RVCATM-TIE", 0, "Vallecano vs Atletico"), leg("KXLALIGAGAME-27JAN02RVCATM-ATM", 0, "Vallecano vs Atletico")], "Vallecano vs Atletico"],
  ["two prizes", [leg("KXPGATOUR-MAST27-SSCH", 0, "2027 The Masters Champion"), leg("KXPGATOUR-MAST27-RMCI", 0, "2027 The Masters Champion")], "2027 The Masters Champion"],
])("%s: only one can win", (_, legs, event) => expect(twoWinners(legs)).toBe(event));

it.each([
  ["one bet", [sf]],
  ["one wins and another doesn't", [sf, { ...buf, side: 1 as const }]],
  ["neither wins", [{ ...sf, side: 1 as const }, { ...buf, side: 1 as const }]],
  ["the champion and the MVP", [sf, leg("KXNFLMVP-27-BPUR", 0, "MVP Winner?")]],
  ["a team and its spread", [leg("KXNFLGAME-27JAN03PHISF-SF", 0, "Philadelphia vs San Francisco"), leg("KXNFLSPREAD-27JAN03PHISF-SF3", 0, "Philadelphia vs San Francisco: Spread")]],
  ["two lines of one total", [leg("KXNFLTOTAL-27JAN03PHISF-40", 0, "Philadelphia vs San Francisco: Total Points"), leg("KXNFLTOTAL-27JAN03PHISF-44", 0, "Philadelphia vs San Francisco: Total Points")]],
  ["two steps of a price", [leg("KXGOLDD-26DEC3117-T3518", 0, "Gold price on Dec 31, 2026?"), leg("KXGOLDD-26DEC3117-T3528", 0, "Gold price on Dec 31, 2026?")]],
  ["a prize that is often shared", [leg("KXNOBELPEACE-27-A", 0, "Nobel Peace Prize Winner?"), leg("KXNOBELPEACE-27-B", 0, "Nobel Peace Prize Winner?")]],
  ["a show with several winners", [leg("KXTRAITORS-27-A", 0, "The Traitors Winner"), leg("KXTRAITORS-27-B", 0, "The Traitors Winner")]],
  ["two lines about the champion", [leg("KXCHAMPWINS-27-T12", 0, "How many wins will the champion have?"), leg("KXCHAMPWINS-27-T13", 0, "How many wins will the champion have?")]],
  ["two lines about the winner, in points", [leg("KXSBWINPTS-27-24", 0, "Super Bowl winner: points"), leg("KXSBWINPTS-27-28.5", 0, "Super Bowl winner: points")]],
  ["several division winners", [leg("KXDIV-27-A", 0, "Division winners"), leg("KXDIV-27-B", 0, "Division winners")]],
])("%s: could still win", (_, legs) => expect(twoWinners(legs)).toBeNull());
