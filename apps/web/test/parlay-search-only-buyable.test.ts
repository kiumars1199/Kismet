// Jan 2, Parlay's search on Polymarket's bets: "lakers over 220" found nothing with 220.5 open at no real price and its neighbours for sale, and "ohio state"
// listed Ohio's game, another school's, when Ohio State's had no real price yet.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, event: string, niche: string, question: string, sides: [string, string], type: string, spread = 0.02): StoreMarket => {
  const m = { ...base, id, event_id: event, niche, market_type: type, question, event, tags: [], spread, starts_at: null, closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: sides[i] })) };
  return { ...m, best: m.sides[1] };
};
const total = (n: number, spread?: number) => bet(`t${n}`, "Lakers vs. Pelicans", "nba", `Lakers vs. Pelicans: O/U ${n}`, ["Over", "Under"], "totals", spread);
const game = (a: string, b: string, niche: string, spread?: number) => bet(`${a}`, `${a} vs. ${b}`, niche, `${a} vs. ${b}`, [a, b], "moneyline", spread);
const markets = [total(216.5), total(220.5, 0.7), total(224.5), game("Ohio", "North Dakota State", "cfb"), game("Ohio State Buckeyes", "Illinois Fighting Illini", "ncaab", 0.77), game("Iowa State", "LSU", "cfb")];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const found = (q: string) => searchParlayBets(store, q, undefined, "polymarket").map((b) => `${b.leg.question} ${b.leg.outcome}`);

it("a line with no real price: the nearest ones that can be bought, on the side typed", () => {
  for (const q of ["lakers over 220", "lakers over 220.5"]) expect(found(q).sort(), q).toEqual(["Lakers vs. Pelicans: O/U 216.5 Over", "Lakers vs. Pelicans: O/U 224.5 Over"]);
  expect(found("lakers over 216.5")).toEqual(["Lakers vs. Pelicans: O/U 216.5 Over"]);   // for sale: that one alone
});
it("a State school with no real price yet is not another school's game", () => {
  expect(found("ohio state")).toEqual([]);
  expect(found("ohio")[0]).toBe("Ohio vs. North Dakota State Ohio");
  expect(found("iowa state")[0]).toBe("Iowa State vs. LSU Iowa State");
});
