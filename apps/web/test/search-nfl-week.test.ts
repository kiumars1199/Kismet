// Dec 27: "nfl week 17" and "chiefs week 17" looked for the words "week" and "17" in a bet's title and found nothing; so did "chiefs parlay".
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import type { Store } from "@/lib/data/store";
import { parse } from "@/lib/search/parse";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = Date.parse("2026-12-27T13:00:00Z") / 1000, D = 86_400;   // a Sunday, week 16
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const row = (t: string, g: string, sub: string, day: number, niche = "sports.nfl") => [t, g, sub, niche, t.split("-")[0], 48, 50, 49, 500, NOW + (day + 1) * D, NOW + day * D + 20_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME-26DEC27DENKC-DEN", "Denver vs Kansas City", "Denver", 0), row("KXNFLGAME-26DEC27DENKC-KC", "Denver vs Kansas City", "Kansas City", 0),
  row("KXNFLGAME-27JAN03KCLV-KC", "Kansas City vs Las Vegas", "Kansas City", 7), row("KXNFLGAME-27JAN03KCLV-LV", "Kansas City vs Las Vegas", "Las Vegas", 7),
  row("KXNBAGAME-27JAN03LALBOS-LAL", "Los Angeles L vs Boston", "Los Angeles L", 7, "sports.nba"),
] } as unknown as KalshiIndexFile);
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const last = (t: string) => t.slice(t.indexOf("-") + 1);
const check = (q: string) => kalshiWordHits(ks, q).map((h) => last(h.id)).sort();
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 25 }, NOW).rows.map((r) => last(r.ticker)).sort();
const next = ["27JAN03KCLV-KC", "27JAN03KCLV-LV"], now = ["26DEC27DENKC-DEN", "26DEC27DENKC-KC"];

it.each([["nfl week 17", next], ["chiefs week 17", next], ["wk 17 nfl", next], ["nfl week 16", now]])("%s: that week's games", (q, want) => {
  expect(check(q)).toEqual(want);
  expect(all(q)).toEqual(want);
});

it("chiefs parlay: the Chiefs' bets", () => {
  expect(check("chiefs parlay")).toEqual([...now, ...next]);
  expect(all("chiefs parlay")).toEqual([...now, ...next]);
});

it("the week's days: Wednesday to Tuesday, counted from Labor Day, also after New Year", () => {
  const week = (q: string, day: string) => { const c = parse(q, { now: Date.parse(day), tz: "America/New_York" }).closes; return c && [c.from, c.to].map((t) => new Date(t).toISOString().slice(0, 10)); };
  expect(week("nfl week 17", "2026-12-27T13:00Z")).toEqual(["2026-12-30", "2027-01-06"]);
  expect(week("week 6", "2025-10-01T13:00Z")).toEqual(["2025-10-08", "2025-10-15"]);
  expect(week("week 18", "2027-01-02T13:00Z")).toEqual(["2027-01-06", "2027-01-13"]);
});

it("a week that is over, and another league's, stay words", () => {
  for (const q of ["nfl week 15", "college football week 17", "week 17 ncaaf"]) expect(parse(q, { now: NOW * 1000 }).text).toEqual(["week", q.includes("15") ? "15" : "17"]);
});
