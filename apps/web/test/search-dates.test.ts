// Dec 26: "jan 1", "nfl 1/3" and "new year's day" looked for "jan" and "1" in a bet's title, and found nothing or bets on other days.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { parse } from "@/lib/search/parse";

const NY = "America/New_York", NOW = Date.UTC(2026, 11, 26, 17) / 1000, at = (iso: string) => Date.parse(iso) / 1000;
type Row = KalshiIndexFile["rows"][number];
const row = (ticker: string, title: string, sub: string, start: number | null, topic = "sports.nfl", close = NOW + 20 * 86_400): Row =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, 50, 52, 51, 100, close, start];
const rows = [
  row("KXNCAAFGAME-27JAN01OSUUGA-OSU", "Ohio St. vs Georgia", "Ohio St.", at("2027-01-01T21:00:00-05:00"), "sports.cfb"),
  row("KXNFLGAME-27JAN03KCDEN-KC", "Kansas City at Denver", "Kansas City", at("2027-01-03T13:00:00-05:00")),
  row("KXNBAGAME-26DEC31BOSNYK-BOS", "Boston at New York", "Boston", at("2026-12-31T19:00:00-05:00"), "sports.nba"),
  row("KXHIGHNY-26DEC27-T40", "Highest temperature in New York on Dec 27, 2026?", "40° or above", null, "weather.nyc", at("2026-12-28T00:59:00-05:00")),
  row("KXDEAL-27-A", "Trade deal before Jan 1, 2027?", "Before Jan 1, 2027", null, "politics", at("2027-01-01T10:00:00-05:00")),
  row("KXFAR-27-A", "Bill signed by June 30?", "June 30", null, "politics", at("2027-07-01T10:00:00-04:00")),
];
beforeEach(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

const day = (q: string) => { const c = parse(q, { now: NOW * 1000, tz: NY }).closes; return c && [new Date(c.from).toLocaleString("en-CA", { timeZone: NY, dateStyle: "short" }), (c.to - c.from) / 3_600_000]; };

it("a date is the next such day, a whole one, in the reader's own zone", () => {
  for (const q of ["jan 1", "january 1st", "Jan. 1", "jan1", "1/1", "01/01", "new year's day", "new years day", "games on jan 1", "nfl jan 1?"]) expect(day(q), q).toEqual(["2027-01-01", 24]);
  for (const q of ["dec 31", "12/31", "new year's eve", "New Year’s Eve", "nye"]) expect(day(q), q).toEqual(["2026-12-31", 24]);
  expect(day("dec 26")).toEqual(["2026-12-26", 12]);   // today: from now
});
it("a deadline, a day far off or gone, a year, a fraction or a name is not a day of games", () => {
  for (const q of ["by jan 31", "before Jan 1", "after jan 2", "june 30", "dec 25", "jan 1 2028", "jan 1, 2028", "feb 30", "24/7", "50/50", "may", "jan 100", "1/1/2028", "march madness", "o/u 47"]) expect(day(q), q).toBeUndefined();
});
it("both searches list that day's bets; a date in the title comes first", () => {
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as unknown as KalshiIndexFile);
  const ks = buildKalshiHomeStore(ix, { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store);
  const name = (id: string) => id.replace(/^(?:kalshi:)?KX/, "").split("-")[0];
  for (const [q, want] of [
    ["new year's day", ["DEAL", "NCAAFGAME"]], ["jan 1", ["DEAL", "NCAAFGAME"]], ["college football jan 1", ["NCAAFGAME"]], ["nfl 1/3", ["NFLGAME"]], ["chiefs jan 3", ["NFLGAME"]], ["chiefs jan 4", []],
    ["celtics new year's eve", ["NBAGAME"]], ["temperature dec 27", ["HIGHNY"]], ["bill june 30", ["FAR"]],
  ] as [string, string[]][]) {
    expect([...new Set(apply(ks, FilterState.parse({ q, tz: NY, view: "markets", group_by_event: false, page_size: 20 })).rows.map((r) => name(r.market.id)))].sort(), `main: ${q}`).toEqual(want);
    expect(searchKalshi(ix, { q, tz: NY, page: 1, page_size: 20 }, NOW).rows.map((r) => name(r.ticker)).sort(), `All bets: ${q}`).toEqual(want);
  }
});

it("New Year's is the eve and the day (Dec 31: \"new year's games\" found nothing)", () => {
  for (const q of ["new years", "new year's", "new years’", "nba new years", "new year's games", "New Year's?"]) expect(day(q), q).toEqual(["2026-12-31", 48]);
  for (const q of ["new year", "new year's resolutions", "new years eve 2028", "new york"]) expect(day(q), q).toBeUndefined();
});
it("the NFL's playoff rounds are the weekends after week 18, once near", () => {
  const p = (q: string, now: string) => { const r = parse(q, { now: Date.parse(now), tz: NY }); return [r.chips.at(-1)?.label, r.closes && new Date(r.closes.from).toLocaleString("en-CA", { timeZone: NY, dateStyle: "short" }), r.text.join(" ")]; };
  for (const q of ["wild card", "wildcard games", "nfl wild card round", "wild-card weekend"]) expect(p(q, "2026-12-31T17:00:00Z"), q).toEqual(["NFL, wild card round", "2027-01-13", ""]);
  expect(p("divisional round", "2027-01-18T17:00:00Z")).toEqual(["NFL, divisional round", "2027-01-20", ""]);
  expect(p("wild card", "2026-10-01T17:00:00Z")[2]).toBe("wild card");   // baseball's
  expect(p("mlb wild card", "2026-12-31T17:00:00Z")[2]).toBe("wild card");
});
