// Dec 31: "indy colts", "cincy", "minny vikings", "nola saints" and "gmen" found nothing.
import { expect, it } from "vitest";
import { shortNames, teamCities } from "@/lib/kalshiTeams";
import { parse } from "@/lib/search/parse";

const words = (q: string) => parse(q, { cities: [] }).text.join(" ");

it.each([
  ["cincy", "cincinnati"], ["minny vikings", "minnesota vikings"], ["nola saints", "new orleans saints"], ["bmore ravens", "baltimore ravens"],
  ["gmen", "new york giants"], ["g men", "new york giants"], ["da bears", "chicago bears"], ["zona cardinals", "arizona cardinals"],
])("%s is searched for as %s", (typed, found) => expect(words(typed)).toBe(found));

// "indy" is the Pacers and the Colts on Kalshi: reading it as Indianapolis would lose the Pacers
it.each(["indy", "aaron nola", "minnesota"])("%s stays as typed", (typed) => expect(words(typed)).toBe(typed));

it("Polymarket's games have the names Kalshi's already have", () => {
  expect(teamCities("nfl", "Browns vs. Colts").join(" ")).toContain("indy");
  expect(teamCities("nba", "Pacers vs. Bulls").join(" ")).toContain("indy");
  expect(teamCities("nfl", "Jaguars vs. Commanders").join(" ")).toContain("jax");
  expect(teamCities("nba", "Rockets vs. Warriors").join(" ")).toContain("gsw");
  expect(shortNames("Carolina Hurricanes vs. Ottawa Senators")).toEqual(["canes", "sens"]);
  expect(shortNames("Alabama Crimson Tide vs. Gonzaga Bulldogs")).toEqual(["bama", "zags"]);
  expect(shortNames("Alabama State Hornets vs. Jackson State Tigers")).toEqual([]);
});
