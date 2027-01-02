// Jan 2: a team's wins in a season read "Pro Basketball: Boston Total Wins: 55+ wins", and its buttons "Boston Total Wins: fewer than 55 wins".
import { expect, it } from "vitest";
import { kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";

const Q = "Pro Basketball: Boston Total Wins";

it("names a team's season wins in plain words, both sides", () => {
  expect(kalshiTitle(Q, "55+ wins")).toBe("Pro Basketball: Boston to win 55 or more games in the regular season");
  expect(kalshiTitle(Q, "Not 55+ wins")).toBe("Pro Basketball: Boston to win fewer than 55 games in the regular season");
  expect(kalshiSideText(Q, "55+ wins")).toBe("55 or more wins");
  expect(kalshiSideText(Q, "Not 55+ wins")).toBe("Fewer than 55 wins");
});

it("leaves a game's totals as they were", () => {
  expect(kalshiTitle("Sacramento vs Denver: Total Points", "Over 225.5 points")).toBe("Sacramento vs Denver: 226 or more points");
});
