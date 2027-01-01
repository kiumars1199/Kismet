// Dec 30: "nba 2 to 1" looked for a 2 and a 1 in the titles, "chiefs win $20" for a 20 and "cheap nba bets" for the word: all three found nothing.
import { expect, it } from "vitest";
import { describe as says, parse } from "@/lib/search/parse";

it("odds without the word", () => {
  for (const q of ["nba 2 to 1", "2 to 1 bets", "2 to 1"]) { expect(parse(q).text, q).toEqual([]); expect(says(parse(q)), q).toContain("Pays ~3x"); }
  expect(says(parse("nfl 10 to 1"))).toBe("NFL · Pays ~11x");
});
it("a score is no odds", () => {
  for (const q of ["arsenal 2 to 1", "correct score 2 to 1", "2-1", "2 to 1 favorite"]) expect(parse(q).pays, q).toBeUndefined();
});
it("what you hope to win is dropped, an amount in a title is not", () => {
  for (const q of ["chiefs win $20", "chiefs to win $20", "chiefs win me $1,500"]) expect(parse(q).text, q).toEqual(["chiefs"]);
  expect(parse("gas above $3").text.join(" ")).toContain("3");
  expect(parse("win $1 million").text.join(" ")).toContain("million");
});
it("cheap bets: the biggest payout first", () => {
  expect(parse("cheap nba bets")).toMatchObject({ text: [], topics: ["sports.nba"], sort: { key: "pays", dir: "desc" } });
});
