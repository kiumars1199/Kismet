// "bitcoin 100k" listed "Will the US add between 75k and 100k jobs", and "bitcoin 90k" nothing (Dec 31): with no bet at that price, the coin's bets.
import { expect, it } from "vitest";
import { parse, relax } from "@/lib/search/parse";

it.each(["bitcoin 100k", "bitcoin 90k", "btc above 90000", "eth $3,000"])("%s: the number is let go, not the coin", (q) => {
  const p = parse(q), r = relax(p, "text")!;
  expect(r.topics).toEqual(p.topics);
  expect(r.topics?.length).toBeGreaterThan(0);
  expect(r.text).toEqual([]);
});
it("a name is kept, and the topic let go, as before", () => {
  const p = parse("nba wembanyama"), r = relax(p, "text")!;
  expect(p.topics?.length).toBeGreaterThan(0);
  expect(r.topics).toBeUndefined();
  expect(r.text).toEqual(p.text);
});
it.each(["fed rate cut", "nba champion"])("%s: a word that means nothing alone does not replace the topic", (q) => {
  const p = parse(q), r = relax(p, "text")!;
  expect(r.topics).toEqual(p.topics);
  expect(r.text).toEqual([]);
});
