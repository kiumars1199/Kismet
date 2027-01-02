// Jan 2, Polymarket's bets: "kc -3.5", "kc ml", "gb packers" and "tb" found nothing, and "phi ml" began with a tennis player called Philipp.
import { expect, it } from "vitest";
import { polyTeam } from "@/lib/check/spread";
import { gameNicknamed, teamCities } from "@/lib/kalshiTeams";
import { parse } from "@/lib/search/parse";

it("a team answers to its letters, in its own league", () => {
  expect(teamCities("nfl", "Chiefs vs. Chargers")).toEqual(expect.arrayContaining(["kc", "lac", "kansas city", "los angeles"]));
  expect(teamCities("nhl", "Philadelphia Flyers vs. Tampa Bay Lightning")).toEqual(["phi", "tb"]);
  expect(teamCities("nhl", "Detroit Red Wings vs. Columbus Blue Jackets")).toEqual(["det", "cbj"]);
  expect(polyTeam("nfl", "Chiefs").has("kc")).toBe(true);
  expect(polyTeam("nfl", "Chargers").has("kc")).toBe(false);
});
it("letters that are a word are left out", () => {
  expect(teamCities("nfl", "Panthers vs. Saints").join(" ")).toBe("carolina new orleans");
  expect(teamCities("nba", "Timberwolves vs. Wizards").join(" ")).toBe("minnesota washington");
});
it("not in college games or tennis", () => {
  expect(teamCities("ncaab", "Jacksonville Dolphins vs. UT Arlington Mavericks")).toEqual([]);
  expect(teamCities("tennis", "Aya El Sayed vs Mia Wainwright")).toEqual([]);
});
it("the team's own game counts as named", () => {
  expect(gameNicknamed({ niche: "nhl", event: "Philadelphia Flyers vs. Anaheim Ducks" }, ["phi"])).toBe(true);
  expect(gameNicknamed({ niche: "nfl", event: "Broncos vs. Patriots" }, ["ne"])).toBe(true);
  expect(gameNicknamed({ niche: "nfl", event: "Broncos vs. Patriots" }, ["phi"])).toBe(false);
});
it("free picks is not a chatbot's free plan", () => {
  expect(parse("free picks today").text).toEqual([]);
  expect(parse("free plan").text).toEqual(["free", "plan"]);
});
