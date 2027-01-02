// Jan 2: "nba wednesday" in Check a bet, with no NBA game that Wednesday, listed Friday's San Antonio game and a college game of Wednesday in turn,
// as if "wednesday" were a second team. "nba tomorrow" already offered other days instead.
import { expect, it } from "vitest";
import { severalAsked } from "@/lib/check/several";

it("a day typed after a name is not a second search", () => {
  for (const q of ["nba wednesday", "nba on wednesday", "lakers celtics sunday", "nhl sat", "nfl this weekend", "chiefs january"]) expect(severalAsked(q), q).toBeUndefined();
});
it("two names still are, and so is a name that holds a day", () => {
  expect(severalAsked("lakers celtics")?.parts).toEqual(["lakers", "celtics"]);
  expect(severalAsked("suns kings")?.parts).toEqual(["suns", "kings"]);
  expect(severalAsked("wednesday and stranger things")?.parts).toEqual(["wednesday", "stranger things"]);
  expect(severalAsked("sheffield wednesday leeds")?.parts).toEqual(["sheffield wednesday", "leeds"]);
});
