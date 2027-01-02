// Jan 2: "who wins tonight" began with "both teams to score" and "games today" with a little-known Counter-Strike match; "alabama" with Alabama State's game.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { anyGame, favorites, mostTraded } from "@/lib/search/anyGame";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const json = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = json("markets"), base = file.markets.find((m: { question: string }) => m.question === "Colts vs. Texans");
const bet = (id: string, event: string, niche: string, hours: number, volume: number, question = event, sides = event.split(" vs. "), type = "moneyline", chance = 0.6): StoreMarket => {
  const m = { ...base, id, event_id: event, slug: event.toLowerCase().replace(/[^a-z]/g, ""), niche, market_type: type, question, event, volume, tags: [], starts_at: null, closes_at: file.meta.scanned_at + hours * 3600, hours_to_close: hours,
    sides: sides.map((outcome, i) => ({ ...base.sides[i], outcome, ask: 0.5, win_prob: i ? 1 - chance : chance, win_prob_low: i ? 1 - chance : chance })) };
  return { ...m, best: m.sides[1] };
};
const markets = [
  bet("cs", "BIG vs. 1113", "esports", 1, 90_000), bet("nba", "Lakers vs. Bulls", "nba", 3, 50_000), bet("epl-h", "Arsenal FC vs. Ipswich Town FC", "soccer", 2, 9_000, "Will Arsenal FC win on 2026-11-17?", ["Yes", "No"]),
  bet("epl-b", "Arsenal FC vs. Ipswich Town FC", "soccer", 2, 9_500, "Arsenal FC vs. Ipswich Town FC: Both Teams to Score", ["Yes", "No"], "props"),
  bet("asu", "Alabama State Hornets vs. Jackson State Tigers", "ncaab", 3, 10), bet("bama", "LSU Tigers vs. Alabama Crimson Tide", "ncaab", 3, 10),
];
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets }, flags: { meta: file.meta, flags: [] }, model: json("model"), backtest: json("backtest") } as never);
const all = (q: string) => apply(store, FilterState.parse({ q, view: "markets", group_by_event: false, win_prob_min: 0 })).rows.map((r) => r.market.id);
const parlay = (q: string) => searchParlayBets(store, q, undefined, "polymarket").map((b) => b.leg.market_id);

it("who wins tonight: only who wins, in any sport or the one named", () => {
  for (const q of ["who wins tonight", "who will win today", "who's winning tonight", "who wins this week"]) expect(parse(q), q).toMatchObject({ topics: ["sports"], marketTypes: ["moneyline"], text: [] });
  expect(all("who wins this week")).not.toContain("epl-b");
  expect(parse("who wins the nba tonight")).toMatchObject({ topics: ["sports.nba"], marketTypes: ["moneyline"] });
  for (const q of ["who wins the super bowl", "who will win", "who wins chiefs bills tonight"]) expect(parse(q).marketTypes, q).toBeUndefined();
});
it("games this week, in a parlay: the most traded first, esports after", () => {
  const ids = parlay("games this week");
  expect(ids[0]).toBe("nba");
  expect(ids.indexOf("cs")).toBeGreaterThan(ids.indexOf("epl-h"));
});
it("a sport or a team named is not any game", () => {
  for (const q of ["nba tonight", "lakers tonight", "games tonight over 60%"]) expect(anyGame(parse(q)), q).toBe(false);
});
it("one bet a game, its favorite to win", () => {
  const rows = mostTraded(markets.filter((m) => m.market_type === "moneyline").map((market) => ({ market })), (m) => m.event_id);
  const own = favorites(rows).map((r) => `${r.market.id} ${r.side.outcome}`);
  expect(own.slice(0, 2)).toEqual(["nba Lakers", "epl-h Yes"]);
  expect(own.at(-1)).toBe("cs BIG");
});
it("alabama is not Alabama State, which still follows", () => expect(all("alabama")).toEqual(["bama", "asu"]));
