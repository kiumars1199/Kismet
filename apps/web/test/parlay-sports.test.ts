// The Parlay list's sport chips: every sport in the list, the biggest first.
import { describe, expect, it } from "vitest";
import { sportsOf } from "@/app/combos/ParlayBuilder";
import { matchBets } from "@/lib/parlay-search";

describe("sportsOf", () => {
  it("counts each sport once, biggest first, ties in list order", () => {
    expect(sportsOf([{ sport: "Tennis" }, { sport: "Soccer" }, { sport: "Soccer" }, { sport: "NBA" }])).toEqual([
      { label: "Soccer", n: 2 }, { label: "Tennis", n: 1 }, { label: "NBA", n: 1 },
    ]);
  });
  it("an empty list has no chips", () => expect(sportsOf([])).toEqual([]));
});

// Owner, Dec 23: "I can't search, I can just add from the given ones". The box over the list narrows it as you type.
describe("matchBets", () => {
  const bets = [
    { title: "Lakers at Celtics: Boston to win", sport: "NBA" },
    { title: "Colts at Texans: Houston to win", sport: "NFL" },
    { title: "Clippers at Spurs: San Antonio to win", sport: "NBA" },
  ];
  it("nothing typed, or only spaces: the whole list, the same array", () => {
    expect(matchBets(bets, "")).toBe(bets);
    expect(matchBets(bets, "   ")).toBe(bets);
  });
  it("a team, in any case", () => expect(matchBets(bets, "celTICS").map((b) => b.title)).toEqual(["Lakers at Celtics: Boston to win"]));
  it("a sport finds every bet in it", () => expect(matchBets(bets, "nba")).toHaveLength(2));
  it("several words all have to match, in any order, across title and sport", () => {
    expect(matchBets(bets, "nba spurs").map((b) => b.title)).toEqual(["Clippers at Spurs: San Antonio to win"]);
    expect(matchBets(bets, "nfl spurs")).toEqual([]);
  });
  it("part of a word is enough while typing", () => expect(matchBets(bets, "hou")).toHaveLength(1));
  it("no match: an empty list", () => expect(matchBets(bets, "yankees")).toEqual([]));
});
