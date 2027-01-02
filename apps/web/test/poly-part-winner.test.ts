// Jan 1, Polymarket's bets: "chiefs win first quarter" listed them to win it by 7 or more, and "chiefs 1st half winner" said no bet matched, with the
// bets on who wins each part of the game open ("Chiefs vs. Chargers: 1Q Moneyline", which Polymarket files under props).
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, question: string, type: string): StoreMarket => {
  const m = { ...base, id, event_id: "g", niche: "nfl", market_type: type, question, event: "Chiefs vs. Chargers", tags: [], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: ["Chiefs", "Chargers"][i] })) };
  return { ...m, best: m.sides[1] };
};
const list = [bet("game", "Chiefs vs. Chargers", "moneyline"), bet("q1", "Chiefs vs. Chargers: 1Q Moneyline", "props"), bet("h1", "Chiefs vs. Chargers: 1H Moneyline", "props"), bet("q1by", "1Q Spread: Chiefs (-6.5)", "spreads"), bet("h1by", "1H Spread: Chiefs (-2.5)", "spreads")];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const ids = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false })).rows.map((r) => `${r.market.id} ${r.side.outcome}`);

it("who wins a part of the game, on the team typed", () => {
  for (const q of ["chiefs win first quarter", "chiefs 1q winner", "chiefs 1q ml", "chargers lose first quarter"]) expect(ids(q), q).toEqual(["q1 Chiefs"]);
  for (const q of ["chargers win 1st half", "chiefs lose 1st half", "first half winner chargers"]) expect(ids(q), q).toEqual(["h1 Chargers"]);
});
it("only the part typed: who wins it comes first, on the team typed", () => {   // Jan 2: "chiefs first half" began with a 10-point spread
  expect(ids("chiefs first half")[0]).toBe("h1 Chiefs");
  expect(ids("chargers 1st half")[0]).toBe("h1 Chargers");
  expect(ids("chiefs first half spread")[0]).toMatch(/^h1by/);
});
it("a margin, a plain part, and the game's own winner are as they were", () => {
  expect(ids("chiefs win first half by 3")).toEqual(["h1by Chiefs"]);
  expect(ids("chiefs 1q").map((x) => x.split(" ")[0]).sort()).toEqual(["q1", "q1by"]);
  expect(ids("chiefs to win")).toEqual(["game Chiefs"]);
  expect(ids("chiefs moneyline")).toEqual(["game Chiefs"]);
});
it("the parlay search has it too", () => {
  expect(searchParlayBets(store, "chiefs win first quarter", undefined, "polymarket")[0]).toMatchObject({ leg: { market_id: "q1", side_index: 0 } });
});
