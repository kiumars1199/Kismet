// Jan 2: "trump out" on Today listed college football's champion ("outright" is among its words), and "fight" the basketball games of Illinois (Fighting Illini).
import { expect, it } from "vitest";
import { wordIn } from "@/lib/data/kalshi-index";
import { buildSearch } from "@/lib/search";
import type { StoreMarket } from "@/lib/types";

const bet = (id: string, question: string, kalshi_ticker?: string) =>
  ({ id, question, event: question, tags: [], niche: "x", category: "other", market_type: "other", derived: {}, volume: 1, kalshi_ticker, sides: [{ outcome: "Yes" }, { outcome: "No" }] }) as unknown as StoreMarket;
const found = (q: string, ...questions: string[]) => [...(buildSearch(questions.map((x, i) => bet(String(i), x)), new Map()).find(q)?.keys() ?? [])];

it("\"out\" is not the beginning of \"outright\"", () => {
  expect(found("out", "Champion outright", "Starmer out in 2027?")).toEqual(["1"]);
  expect(wordIn("champion outright", "out")).toBe(0);
});
it("\"fight\" is not a Fighting Illini or a misspelled night", () => {
  expect(found("fight", "Fighting Illini to win", "Late night show")).toEqual([]);
  expect(found("fights", "UFC fights on Saturday")).toEqual(["0"]);
  expect(found("fighting illini", "Fighting Illini to win")).toEqual(["0"]);
});
