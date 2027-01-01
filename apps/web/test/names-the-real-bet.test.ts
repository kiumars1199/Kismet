// Dec 31, on the real published list: 54 bets on corners were named as bets on goals, 34 on the first half as the whole game, so someone could buy a
// different bet than the one they read.
import { expect, it } from "vitest";
import { plainTitle } from "@/lib/card";

const names = (question: string) => (["Over", "Under"] as const).map((outcome, side_index) =>
  plainTitle({ question, event: "Real Madrid CF vs. Getafe CF - Total Corners", category: "sports", niche: "soccer", market_type: "totals" } as never, { outcome, side_index } as never));

it.each([
  ["Real Madrid CF vs. Getafe CF: O/U 7.5 Total Corners", "Real Madrid vs Getafe: 8 or more corners", "Real Madrid vs Getafe: 7 or fewer corners"],
  ["Real Madrid CF vs. Getafe CF: 1st Half O/U 3.5 Total Corners", "Real Madrid vs Getafe: 4 or more corners in the 1st half", "Real Madrid vs Getafe: 3 or fewer corners in the 1st half"],
  ["Real Madrid CF vs. Getafe CF: Real Madrid CF O/U 2.5 Corners", "Real Madrid: 3 or more corners", "Real Madrid: 2 or fewer corners"],
  ["Real Madrid CF vs. Getafe CF: Getafe CF O/U 0.5", "Getafe to score 1 or more goals", "Getafe to score no goals"],
])("%s", (q, over, under) => expect(names(q)).toEqual([over, under]));

it.each([
  ["1st Half Spread: AS Monaco FC (-1.5)", "AS Monaco FC vs. OGC Nice - More Markets", "soccer", ["AS Monaco FC", "OGC Nice"], ["AS Monaco to win by 2 or more goals in the 1st half", "OGC Nice to win, or lose by 1 or less in the 1st half"]],
  ["OpenAI vs Meta — higher valuation on December 31?", "OpenAI vs Meta — higher valuation on December 31?", "ai", ["OpenAI", "Meta"], ["OpenAI to be worth more than Meta on Dec 31", "Meta to be worth more than OpenAI on Dec 31"]],
  ["Will Ethereum hit $1,000 or $3,000 first?", "Will Ethereum hit $1,000 or $3,000 first?", "ethereum", ["$1,000", "$3,000"], ["Ethereum to hit $1,000 before $3,000", "Ethereum to hit $3,000 before $1,000"]],
  ["Rockets vs. Warriors: Race to 10 Points", "Rockets vs. Warriors", "nba", ["Rockets", "Warriors"], ["Rockets to score 10 points first", "Warriors to score 10 points first"]],
  ["Rockets vs. Warriors: Odd/Even Score", "Rockets vs. Warriors", "nba", ["Odd", "Even"], ["Rockets vs Warriors: an odd number of points in total", "Rockets vs Warriors: an even number of points in total"]],
  ["FC Felgueiras vs. CF Estrela da Amadora: Team to Advance", "FC Felgueiras vs. CF Estrela da Amadora - More Markets", "soccer", ["FC Felgueiras", "CF Estrela da Amadora"], ["Felgueiras to advance", "Estrela da Amadora to advance"]],
  ["Wake Forest Total Touchdowns: O/U 2.5", "Texas vs. Wake Forest", "cfb", ["Over", "Under"], ["Wake Forest: 3 or more touchdowns", "Wake Forest: 2 or fewer touchdowns"]],
  ["Texas vs. Wake Forest: Total Defensive/Special Teams Touchdowns O/U 0.5", "Texas vs. Wake Forest", "cfb", ["Over", "Under"], ["Texas vs Wake Forest: 1 or more defensive/special teams touchdowns", "Texas vs Wake Forest: no defensive/special teams touchdowns"]],
  ["Will the Kansas City Chiefs win more than 10.5 games in the 2026 NFL Regular Season?", "Pro Football: 2026 Regular Season Win Totals", "nfl", ["O 10.5", "U 10.5"], ["Kansas City Chiefs to win 11 or more games in the 2026 NFL Regular Season", "Kansas City Chiefs to win 10 or fewer games in the 2026 NFL Regular Season"]],
  ["Zay Flowers: Longest Reception O/U 24.5", "Ravens vs. Bengals - Player Props", "nfl", ["Over", "Under"], ["Zay Flowers: longest reception of 25 or more yards", "Zay Flowers: longest reception of 24 or fewer yards"]],
  ["Rockets vs. Warriors: Something New", "Rockets vs. Warriors", "nba", ["Rockets", "Warriors"], ["Rockets vs. Warriors: Something New: Rockets", "Rockets vs. Warriors: Something New: Warriors"]],
  ["Counter-Strike: BIG vs 1113 (BO3) - RES Showdown Europe Playoffs", "Counter-Strike: BIG vs 1113 (BO3) - RES Showdown Europe Playoffs", "esports", ["BIG", "1113"], ["BIG to win", "1113 to win"]],
])("%s", (question, event, niche, outcomes, want) =>
  expect((outcomes as string[]).map((outcome, side_index) => plainTitle({ question, event, category: "sports", niche, market_type: "" } as never, { outcome, side_index } as never))).toEqual(want));
