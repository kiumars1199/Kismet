// Jan 1, Polymarket's bets: "chiefs by more than 7" and "lakers win by double digits" found nothing with that bet open, "lakers by 10" was 11 or more,
// and "chiefs -12.5" with no such line listed the Chiefs to score 13 or more.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { plainLines } from "@/lib/search/typed";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, question: string, sides: [string, string], type: string): StoreMarket => {
  const m = { ...base, id, event_id: "g", niche: "nfl", market_type: type, question, event: "Chiefs vs. Chargers", tags: [], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: sides[i] })) };
  return { ...m, best: m.sides[1] };
};
const by = (n: number) => bet(`kc${n}`, `Spread: Chiefs (-${n})`, ["Chiefs", "Chargers"], "spreads");
const list = [...[3.5, 6.5, 7.5, 9.5, 10.5, 13.5].map(by), bet("lac2.5", "Spread: Chargers (-2.5)", ["Chargers", "Chiefs"], "spreads"), bet("tt12.5", "Chiefs Team Total: O/U 12.5", ["Over", "Under"], "totals")];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const all = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false }));
const ids = (q: string) => all(q).rows.map((r) => `${r.market.id} ${r.side.outcome}`);

it("a margin in words is that spread, on the team typed", () => {
  for (const q of ["chiefs by 7", "chiefs by at least 7", "chiefs to win by 7 or more", "chiefs win by 7+ points"]) expect(ids(q), q).toEqual(["kc6.5 Chiefs"]);
  for (const q of ["chiefs by more than 7", "chiefs win by over 7 points"]) expect(ids(q), q).toEqual(["kc7.5 Chiefs"]);
  for (const q of ["chiefs by 10", "chiefs win by double digits"]) expect(ids(q), q).toEqual(["kc9.5 Chiefs"]);
  expect(all("chiefs by 10").search?.relaxed).toBeFalsy();
});
it("no such spread: the nearest ones, and it says so; never a total with the same number", () => {
  expect(ids("chiefs -12.5").sort()).toEqual(["kc10.5 Chiefs", "kc13.5 Chiefs"]);
  expect(all("chiefs -12.5").search?.relaxed).toMatch(/nearest numbers/);
  expect(ids("chiefs over 12.5")).toEqual(["tt12.5 Over"]);
});
it("other uses of by are left alone", () => {
  for (const q of ["trump out by 20 january", "chiefs not by 10", "chiefs vs chargers by 8", "chiefs lose by 3", "bitcoin 100k by 2027", "chiefs under 7 by 3", "chiefs win by 1"]) expect(plainLines(q), q).toBe(q);
});
