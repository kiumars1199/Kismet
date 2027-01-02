// Dec 30, Kalshi's own bets: "MVP: Brock Purdy to win" read "Starts Mar 14" on its page and "Starts in 73 days" on All bets, as if it were a game. That
// is the day Kalshi expects to settle it. Only a bet whose code names a day and teams has a start.
import { expect, it } from "vitest";
import { kalshiKeeps, kalshiWhen } from "@/lib/filters/kalshiList";
import { timeIsStart } from "@/lib/format";

const settled = 1_805_025_600, deadline = 1_833_980_400;
it.each([["KXNFLMVP-27-BPUR", false], ["KXSB-27-SF", false], ["KXNCAAF-27-OSU", false], ["KXNFLGAME-27JAN03SFSEA-SF", true], ["KXMLBGAME-26APR011905NYYBOS-NYY", true]])("%s: a start: %s", (ticker, start) => {
  expect(timeIsStart({ category: "sports", starts_at: settled, closes_at: settled, kalshi_ticker: ticker })).toBe(start);
  expect(kalshiWhen({ ticker, topic: "sports.nfl", starts_at: settled, closes_at: deadline })).toEqual({ at: settled, start });   // the day itself stays
});
it("a Closes filter still goes by that day, not by Kalshi's deadline a year later", () => {
  const row = { ticker: "KXNFLMVP-27-BPUR", topic: "sports.nfl", ask_cents: 66, starts_at: settled, closes_at: deadline };
  expect(kalshiKeeps(row, { closes_to: settled + 60 }, 1_800_000_000)).toBe(true);
});
