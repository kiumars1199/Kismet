// Dec 31, on the real lists: "jan 1 games" began with the weather, "new years eve games" listed only snow, "week 18" Ethereum at $1,800, "serie a"
// Netflix's "Limited Series", "ashes" songs by Ashe, "nvidia stock" every company's, and "live games" everything.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Store } from "@/lib/data/store";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { buildSearch } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";
import type { KalshiIndexFile, StoreMarket } from "@/lib/types";

const tz = "America/New_York", NOW = Date.UTC(2026, 11, 31, 1) / 1000, at = (iso: string) => Date.parse(iso) / 1000;
const row = (ticker: string, title: string, topic: string, start: number | null, close = NOW + 20 * 86_400) => [ticker, title, "Yes", topic, ticker.split("-")[0]!, 50, 52, 51, 100, close, start];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNCAAFGAME-A", "Ohio St. vs Georgia", "sports.cfb", at("2027-01-01T21:00:00-05:00")),
  row("KXNFLGAME-B", "Kansas City at Denver", "sports.nfl", at("2027-01-10T13:00:00-05:00")),
  row("KXNBAGAME-C", "Boston at New York", "sports.nba", at("2026-12-31T19:00:00-05:00")),
  row("KXHIGHNY-D", "Highest temperature in New York on Jan 1, 2027?", "weather.nyc", null, at("2027-01-02T00:59:00-05:00")),
  row("KXSNOW-E", "Snow in Chicago on New Year's Eve?", "weather.precipitation", null, at("2026-12-31T23:59:00-05:00")),
  row("KXETH-F", "Ethereum above $1,800 this week 18?", "crypto", null, at("2027-01-05T00:59:00-05:00")),
  row("KXSHOW-G", "The Twin: Limited Series to be the top show?", "culture", null),
] } as unknown as KalshiIndexFile);
beforeEach(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

const name = (id: string) => id.replace(/^(?:kalshi:)?KX/, "").split("-")[0];
it.each([
  ["jan 1 games", ["NCAAFGAME"]], ["new years eve games", ["NBAGAME"]], ["week 18", ["NFLGAME"]], ["serie a", []],
  ["snow new years eve", ["SNOW"]], ["temperature jan 1", ["HIGHNY"]], ["limited series", ["SHOW"]],
])("%s", (q, want) => {
  const ks = buildKalshiHomeStore(ix, { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store);
  expect(apply(ks, FilterState.parse({ q, tz, view: "markets", group_by_event: false, page_size: 20 })).rows.map((r) => name(r.market.id)), "main").toEqual(want);
  expect(searchKalshi(ix, { q, tz, page: 1, page_size: 20 }, NOW).rows.map((r) => name(r.ticker)), "All bets").toEqual(want);
});
it("live games, and games starting soon, are sports, the soonest first", () => {
  for (const q of ["live games", "games starting soon"]) expect(parse(q), q).toMatchObject({ topics: ["sports"], sort: { key: "closes", dir: "asc" } });
  expect(parse("closing soon").topics).toBeUndefined();
});
it("a company is a name, next to stock and on its own (its topic had no bets, Dec 31)", () => {
  expect(parse("nvidia stock")).toMatchObject({ topics: ["finance.stocks"], text: ["nvidia"] });
  for (const q of ["google stock", "google stock price", "google share price"]) expect(parse(q), q).toMatchObject({ topics: ["finance.stocks"], text: ["google"] });
  expect(parse("nvda stock").text).toEqual(["nvidia"]);
  expect(parse("tesla stock price").text).toEqual(["tesla"]);
  expect(parse("nvidia")).toMatchObject({ text: ["nvidia"] });
  expect(parse("stocks").text).toEqual([]);
});
it("on Polymarket: two letters are meant whole, and a sport's name is not a song's", () => {
  const market = (id: string, question: string) => ({ id, slug: id, question, event: question, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], volume: 1, derived: {}, best: { win_prob: 0.5 } }) as unknown as StoreMarket;
  const search = buildSearch([market("ukraine", "Ukraine election by March?"), market("uk", "UK election in 2027?"), market("song", "Stop The Wedding! - Ashe"), market("show", "The Twin: Limited Series")], new Map());
  const found = (q: string) => [...(search.find(q) ?? new Map()).keys()];
  expect(found("uk election")).toEqual(["uk"]);
  expect(found("ashes")).toEqual([]);
  expect(found("serie a")).toEqual([]);
  expect(found("ashe")).toEqual(["song"]);
});
