// Dec 31, on Kalshi's real bets: "oscars" found none of the 44 open ("oscar" did), "s&p 500" only the one with a 500 in its numbers, and "aoc" nobody.
import { expect, test } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search";
import { parse } from "@/lib/search/parse";

const NOW = 1_800_000_000;
const BETS = [
  ["KXOSCARPIC-27-ODY", "Oscar Winner: Best Picture", "The Odyssey", "culture.awards"], ["KXGRAMMYAOTY-27-X", "Grammy for Album of the Year", "Somebody", "culture.awards"],
  ["KXEMMYCSERIES-27-X", "Emmy for Best Comedy", "Something", "culture.awards"],
  ["KXINX-26DEC31H1600-B7512", "S&P price range on Dec 31, 2026 at 4pm EST?", "7,500 to 7,524.9999", "finance.daily-close"],
  ["KXINX-26DEC31H1600-B7612", "S&P price range on Dec 31, 2026 at 4pm EST?", "7,600 to 7,624.9999", "finance.daily-close"],
  ["KXPRESNOMD-28-AOC", "2028 Democratic presidential nominee", "Alexandria Ocasio-Cortez", "politics.elections"], ["KXPRESNOMD-28-GN", "2028 Democratic presidential nominee", "Gavin Newsom", "politics.elections"],
  ["KXPRESPERSON-28-JVAN", "2028 U.S. Presidential Election winner?", "J.D. Vance", "politics.elections"], ["KXNETFLIXRANKSHOW-27JAN04-EMI", "Top US Netflix Show this week?", "Emily in Paris: Season 6", "culture.top-netflix"],
] as const;
const all = indexFromFile({ meta: { fetched_at: NOW }, rows: BETS.map(([k, t, o, topic]) => [k, t, o, topic, k.split("-")[0], 40, 42, 41, 9, NOW + 9e5, null]) } as never);
const today = buildSearch(BETS.map(([k, t, o, topic]) => ({ id: k, question: t, event: t, slug: k.toLowerCase(), sides: [{ outcome: o }, { outcome: `Not ${o}` }], tags: [], niche: "", category: topic.split(".")[0], market_type: "props", derived: {} })) as never, new Map());

test.each([
  ["oscars", ["KXOSCARPIC-27-ODY"]], ["grammys", ["KXGRAMMYAOTY-27-X"]], ["emmys", ["KXEMMYCSERIES-27-X"]],
  ["s&p 500", ["KXINX-26DEC31H1600-B7512", "KXINX-26DEC31H1600-B7612"]], ["sp500", ["KXINX-26DEC31H1600-B7512", "KXINX-26DEC31H1600-B7612"]],
  ["spx", ["KXINX-26DEC31H1600-B7512", "KXINX-26DEC31H1600-B7612"]], ["s and p 500", ["KXINX-26DEC31H1600-B7512", "KXINX-26DEC31H1600-B7612"]],
  ["aoc", ["KXPRESNOMD-28-AOC"]],
] as [string, string[]][])("%s", (q, want) => {
  const text = parse(q, { cities: [], now: NOW * 1000 }).text.join(" ");
  expect([...today.find(text)!.keys()].sort(), "Today").toEqual(want);
  expect(searchKalshi(all, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker).sort(), "All bets").toEqual(want);
});
test.each([
  ["best movie", ["KXOSCARPIC-27-ODY"]], ["best film of the year", ["KXOSCARPIC-27-ODY"]], ["movie awards", ["KXOSCARPIC-27-ODY"]],
  ["next president", ["KXPRESPERSON-28-JVAN"]], ["number 1 on netflix", ["KXNETFLIXRANKSHOW-27JAN04-EMI"]], ["top show on netflix", ["KXNETFLIXRANKSHOW-27JAN04-EMI"]],
  ["stock market", ["KXINX-26DEC31H1600-B7512", "KXINX-26DEC31H1600-B7612"]], ["stock market today", []],
] as [string, string[]][])("in other words: %s", (q, want) => {
  expect(searchKalshi(all, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker).sort()).toEqual(want);
});
test("an S&P level is still found by its number", () => {
  expect(searchKalshi(all, { q: "s&p 500 7600", page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker)).toEqual(["KXINX-26DEC31H1600-B7612"]);
});
test("the Oscars are not a player called Oscar", () => {
  const bet = (id: string, question: string, category: string) => ({ id, question, event: question, slug: id, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], niche: "", category, market_type: "props", derived: {}, best: { win_prob: 0.5 } });
  const ix = buildSearch([bet("delp", "Oscar Delp: Anytime Touchdown", "sports"), bet("film", "Oscar Winner: Best Picture", "culture")] as never, new Map());
  expect([...ix.find("oscars")!.keys()]).toEqual(["film"]);
  expect([...ix.find("oscar delp")!.keys()]).toEqual(["delp"]);
});
