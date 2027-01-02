// Jan 1, Polymarket's bets: "shai over 24.5" found nothing with that bet open (its sides are Yes and No, so it held neither "over" nor "under"), and
// "shai over 30" found nothing instead of his nearest lines.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { nearLines } from "@/lib/filters/nearLines";
import { FilterState } from "@/lib/filters/state";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, question: string, sides: [string, string], type: string): StoreMarket => {
  const m = { ...base, id, event_id: "g", niche: "nba", market_type: type, question, event: "Heat vs. Thunder", tags: [], closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: sides[i] })) };
  return { ...m, best: m.sides[1] };
};
const shai = (what: string, n: number) => bet(`${what}${n}`, `Shai Gilgeous-Alexander: ${what} O/U ${n}`, ["Yes", "No"], "props");
const list = [shai("Points", 24.5), shai("Points", 19.5), shai("Points", 39.5), shai("Assists", 5.5), shai("Rebounds", 1.5), shai("Rebounds", 2.5), ...[220.5, 232.5].map((n) => bet(`t${n}`, `Heat vs. Thunder: O/U ${n}`, ["Over", "Under"], "totals"))];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
const near = (q: string) => nearLines(store, q)?.rows.map((r) => `${r.market.id} ${r.side.outcome}`);
const all = (q: string) => marketsPage(store, FilterState.parse({ q, view: "markets", group_by_event: false }));

it("the exact line, on the side typed", () => {
  expect(all("shai over 24.5").rows.map((r) => [r.market.id, r.side.outcome])).toEqual([["Points24.5", "Yes"]]);
  expect(all("shai under 24.5").rows.map((r) => r.side.outcome)).toEqual(["No"]);
  expect(all("shai over 24.5").search?.relaxed).toBeFalsy();
});
it("no such line: the nearest below and above, and it says so", () => {
  expect(near("shai over 30")).toEqual(["Points24.5 Yes", "Points39.5 Yes"]);   // not 19.5, nor his assists
  expect(near("shai under 30")).toEqual(["Points24.5 No", "Points39.5 No"]);
  expect(near("heat over 300")).toEqual(["t232.5 Over"]);
  expect(all("shai over 30").rows).toHaveLength(2);
  expect(all("shai over 30").search?.relaxed).toMatch(/nearest numbers/);
});
it("nothing near, or nobody named: nothing", () => {
  expect([near("shai over 200"), near("over 30"), near("shai"), near("shai 3")]).toEqual([undefined, undefined, undefined, undefined]);
});
it("a small number with what he does: that line, and no note when it is there", () => {
  expect(near("shai 3 rebounds")).toEqual(["Rebounds2.5 Yes"]);
  expect(near("shai 4 rebounds")).toEqual(["Rebounds2.5 Yes"]);
  expect(all("shai 3 rebounds").search?.relaxed).toBeFalsy();
  expect(all("shai 4 rebounds").search?.relaxed).toMatch(/nearest numbers/);
});
it("a league and a number: each game's nearest totals, close to it, on the side typed", () => {   // Jan 1: "nfl over 45.5" found nothing
  expect(near("nba over 230.5")).toEqual(["t232.5 Over", "t220.5 Over"]);
  expect(near("under 230.5 points nba")).toEqual(["t232.5 Under", "t220.5 Under"]);
  expect(near("nba over 220.5")).toEqual(["t220.5 Over"]);
  expect([near("nba over 180"), near("nba 230.5"), near("nfl over 230.5")]).toEqual([undefined, undefined, undefined]);
  expect(all("nba over 231").search?.relaxed).toMatch(/nearest numbers/);
});
it("a league and its sport: the league only", () => {   // "premier league over 2.5 goals" began with Monaco against Nice
  const topics = (q: string) => parse(q).topics;
  expect(topics("premier league over 2.5 goals")).toEqual(["sports.soccer.premier-league"]);
  expect(topics("soccer la liga")).toEqual(["sports.soccer.la-liga"]);
  expect(topics("nfl nba")).toEqual(["sports.nfl", "sports.nba"]);
  expect(topics("over 2.5 goals")).toEqual(["sports.soccer"]);
});
