// Dec 30: "gold" on Today began with Houston vs Golden State, before Kalshi's gold prices. Kalshi's full list already put the whole word first.
import { expect, it } from "vitest";
import { buildSearch } from "@/lib/search/index";

const bet = (id: string, question: string, outcome: string, category: string) =>
  ({ id: `kalshi:${id}`, kalshi_ticker: id, question, event: question, slug: id, sides: [{ outcome }, { outcome: `Not ${outcome}` }], best: { win_prob: 0.6 }, tags: [], niche: "", category, market_type: "yes/no", derived: {}, volume: 10 });
const BETS = [
  bet("KXNBAGAME-26DEC30HOUGSW-HOU", "Houston vs Golden State", "Houston", "sports"),
  bet("KXNHLGAME-26DEC30EDMDAL-EDM", "Edmonton vs Dallas", "Edmonton", "sports"),
  // one bet per price, as Kalshi has them: a word many bets have scores lower than a rare one, which put the one game first
  ...Array.from({ length: 40 }, (_, i) => bet(`KXGOLDD-26DEC3017-T${3406 + i * 10}`, "Gold price on Dec 30, 2026 at 5:00 PM EST?", `Above $${3406 + i * 10}`, "finance")),
  ...Array.from({ length: 40 }, (_, i) => bet(`KXWTI-26DEC30-T${50 + i}`, "WTI oil price on Dec 30, 2026?", `Above $${50 + i}`, "finance")),
];
const search = buildSearch(BETS as never, new Map());
const order = (q: string) => [...new Set([...search.find(q)!].sort((a, b) => b[1] - a[1]).map(([id]) => id.split(":")[1]!.split("-")[0]))];

it("a word typed whole finds the bets that have it first, and the longer words after", () => {
  expect(order("gold")).toEqual(["KXGOLDD", "KXNBAGAME"]);
  expect(order("oil")).toEqual(["KXWTI", "KXNHLGAME"]);
  expect(order("golden")).toEqual(["KXNBAGAME"]);
  expect(order("oilers")).toEqual(["KXNHLGAME"]);
});
