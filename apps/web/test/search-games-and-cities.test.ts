// Dec 31, on Polymarket's real list: "games tonight" began with Bitcoin, "over 2.5" with GPT releases, and "kansas city chiefs" missed their game.
import { expect, it } from "vitest";
import { buildSearch } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const market = (id: string, question: string, niche: string, event = question) => ({ id, slug: id, question, event, niche, category: niche === "ai" ? "tech" : "sports", market_type: "moneyline", sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [niche], volume: 1, derived: {}, best: { win_prob: 0.5 } }) as unknown as StoreMarket;
const search = buildSearch([
  market("chiefs", "Chiefs vs. Chargers", "nfl"), market("lakers", "Lakers vs. Celtics", "nba"), market("kelce", "Travis Kelce: Anytime Touchdown", "nfl", "Chiefs vs. Chargers"),
  market("panthers", "Panthers vs. Saints", "nfl"), market("gpt", "Next GPT Sol (6.3+) released by Dec 31?", "ai"), market("goals", "Getafe vs. Sevilla: O/U 2.5 over", "soccer"), market("curry", "Stephen Curry: 3+ threes", "nba", "Warriors vs. Suns"),
], new Map());
const found = (q: string) => [...(search.find(q) ?? new Map()).keys()].sort();

it("a team by its city, though Polymarket leaves the city out", () => {
  expect(found("kansas city chiefs")).toEqual(["chiefs", "kelce"]);
  expect(found("los angeles lakers")).toEqual(["lakers"]);
  expect(found("boston celtics")).toEqual(["lakers"]);
  expect(found("golden state warriors")).toEqual(["curry"]);
  expect(found("golden state")).toEqual(["curry"]);   // listed the Georgia State Panthers
  expect(found("golden state valkyries")).toEqual([]);
  expect(found("gold")).toEqual([]);
  expect(found("florida panthers")).toEqual([]);
});
it("the end of a longer number is not a line", () => {
  expect(found("over 2.5")).toEqual(["curry", "goals"]);
});
it("games and matches on their own are sports", () => {
  for (const q of ["games tonight", "matches this weekend", "best games today"]) expect(parse(q).topics, q).toEqual(["sports"]);
  expect(parse("nba games tonight").topics).toEqual(["sports.nba"]);
  expect(parse("the game").topics).toBeUndefined();
  expect(parse("squid game").topics).toBeUndefined();
  expect(parse("tonight").topics).toBeUndefined();
});
it("manchester united is not Manchester City against Leeds United", () => {
  const epl = buildSearch([market("derby", "Manchester City FC vs. Manchester United FC", "soccer"), market("leeds", "Leeds United FC vs. Manchester City FC", "soccer"), market("brighton", "Brighton FC vs. Manchester United FC", "soccer")], new Map());
  expect([...epl.find("manchester united")!.keys()].sort()).toEqual(["brighton", "derby"]);
  expect(epl.find("leeds united")!.has("leeds")).toBe(true);
});
