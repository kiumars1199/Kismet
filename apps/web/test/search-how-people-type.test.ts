// Dec 26: words fans type that found no Kalshi bet: "chiefs to win", "chiefs ml", "chiefs spread" (every Kalshi bet's type is "yes/no"), "eagles
// sunday", "monday night football" (the day was looked for in the title), "ny giants", "philly", "superbowl".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";
import { parse, timeWindow } from "@/lib/search/parse";

const NOW = Date.UTC(2026, 11, 25, 17) / 1000;   // Friday noon in New York
const DAY = 86_400, CLOSE = NOW + 20 * DAY, SUN = NOW + 2 * DAY + 3600, MON = NOW + 3 * DAY + 8 * 3600;   // Sunday 1 PM, Monday 8 PM
type Row = KalshiIndexFile["rows"][number];
const row = (ticker: string, title: string, sub: string, start: number | null, topic = "sports.nfl"): Row =>
  [ticker, title, sub, topic, ticker.split("-")[0]!, 50, 52, 51, 100, CLOSE, start];
const rows = [
  row("KXNFLGAME-26DEC27KCDEN-KC", "Kansas City at Denver Winner?", "Kansas City", SUN),
  row("KXNFLSPREAD-26DEC27KCDEN-KC3", "Kansas City wins by over 3.5 points?", "Kansas City wins by over 3.5 points", SUN),
  row("KXNFLTOTAL-26DEC27KCDEN-44", "Kansas City at Denver: Total Points", "Over 44.5 points scored", SUN),
  row("KXNFLGAME-26DEC28PHINYG-PHI", "Philadelphia at New York G Winner?", "Philadelphia", MON),
  row("KXSB-27-KC", "Will Kansas City win the 2027 Pro Football Championship?", "Kansas City", null),
];

beforeEach(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

async function finder() {
  const { indexFromFile } = await import("@/lib/data/kalshi-index");
  const { buildKalshiHomeStore } = await import("@/lib/data/kalshi-home");
  const { apply } = await import("@/lib/filters/apply");
  const { FilterState } = await import("@/lib/filters/state");
  const base = { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
  const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as unknown as KalshiIndexFile), base);
  return (q: string, tz: string | null = "America/New_York") => apply(ks, FilterState.parse({ q, tz: tz ?? undefined, view: "markets", group_by_event: false, page_size: 20 })).rows
    .map((r) => r.market.id.replace("kalshi:KX", "").split("-")[0]).sort();
}

// Dec 26: "super bowl mvp" and "afc champion" found nothing: Kalshi writes "Pro Football Championship MVP" and "American Football Conference Champion"
it("titles by the name fans use, in both searches", async () => {
  const { indexFromFile, searchKalshi } = await import("@/lib/data/kalshi-index");
  const { buildKalshiHomeStore } = await import("@/lib/data/kalshi-home");
  const { apply } = await import("@/lib/filters/apply");
  const { FilterState } = await import("@/lib/filters/state");
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
    row("KXNFLSBMVP-27-PMAH", "Pro Football Championship MVP", "Patrick Mahomes", null),
    row("KXNFLAFCCHAMP-26-KC", "American Football Conference Champion", "Kansas City", null),
    row("KXNFLNFCCHAMP-26-PHI", "National Football Conference Champion", "Philadelphia", null),
    row("KXNFLNFCEAST-26-DAL", "National Football Conference East Winner", "Dallas", null),
    row("KXMLBWSMVP-27-SOHT", "Pro Baseball Championship MVP", "Shohei Ohtani", null, "sports.mlb"),
    row("KXNCAAF-27-OSU", "NCAAF Championship", "Ohio St.", null, "sports.cfb"),
    row("KXSB-27-KC", "2027 Pro Football Champion", "Kansas City", null),
  ] } as unknown as KalshiIndexFile);
  const base = { markets: [], meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
  const ks = buildKalshiHomeStore(ix, base);
  for (const [q, want] of [
    ["super bowl mvp", ["NFLSBMVP"]], ["mahomes super bowl mvp", ["NFLSBMVP"]], ["afc champion", ["NFLAFCCHAMP"]], ["chiefs afc", ["NFLAFCCHAMP"]], ["nfc champion", ["NFLNFCCHAMP"]], ["eagles nfc", ["NFLNFCCHAMP"]], ["nfc east", ["NFLNFCEAST"]],
    ["national championship", ["NCAAF"]], ["college football playoff", ["NCAAF"]], ["chiefs super bowl", ["SB"]],
  ] as [string, string[]][]) {
    const name = (id: string) => id.replace(/^(?:kalshi:)?KX/, "").split("-")[0];
    expect(apply(ks, FilterState.parse({ q, view: "markets", group_by_event: false, page_size: 20 })).rows.map((r) => name(r.market.id)), `main: ${q}`).toEqual(want);
    expect(searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => name(r.ticker)), `All bets: ${q}`).toEqual(want);
  }
  expect(searchKalshi(ix, { q: "world series mvp", page: 1, page_size: 20 }, NOW).rows.map((r) => r.ticker)).toEqual(["KXMLBWSMVP-27-SOHT"]);
});

describe("the main search finds Kalshi's bets by the words fans use", () => {
  it("kinds of bet: the winner, the spread, the total", async () => {
    const find = await finder();
    expect(find("chiefs")).toEqual(["NFLGAME", "NFLSPREAD", "NFLTOTAL", "SB"]);
    for (const q of ["chiefs ml", "chiefs m/l", "chiefs moneyline", "chiefs money line", "chiefs to win", "chiefs winners"]) expect(find(q), q).toEqual(["NFLGAME", "SB"]);
    expect(find("chiefs spread")).toEqual(["NFLSPREAD"]);
    expect(find("chiefs total")).toEqual(["NFLTOTAL"]);
  });
  it("the Super Bowl, which Kalshi's title may not name", async () => {
    const find = await finder();
    for (const q of ["super bowl", "superbowl", "super bowl winner", "chiefs super bowl"]) expect(find(q), q).toEqual(["SB"]);
  });
  it("days, and the NFL's nights by their TV names", async () => {
    const find = await finder();
    expect(find("chiefs sunday")).toEqual(["NFLGAME", "NFLSPREAD", "NFLTOTAL"]);
    expect(find("chiefs this monday")).toEqual([]);
    for (const q of ["mnf", "monday night football", "eagles monday"]) expect(find(q), q).toEqual(["NFLGAME"]);
    expect(find("mnf", null)).toEqual(["NFLGAME"]);   // no time zone sent (Check a bet): US Eastern; that game is on Tuesday in UTC
  });
  it("teams as fans write them", async () => {
    const find = await finder();
    for (const q of ["ny giants", "philly", "eagles"]) expect(find(q), q).toEqual(["NFLGAME"]);
    expect(find("kc chiefs")).toEqual(find("chiefs"));
  });
  it("two letters typed the wrong way round", async () => {
    const find = await finder();
    expect(find("cheifs")).toEqual(find("chiefs"));
    expect(find("eagels")).toEqual(find("eagles"));
    expect(find("cheifs zzyzx")).toEqual([]);
    expect(find("cheifs broncso")).toEqual(find("chiefs broncos"));   // both words
  });
});

it("All bets reads short names too, and still wants every word that names something", async () => {
  const { indexFromFile, searchKalshi } = await import("@/lib/data/kalshi-index");
  const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as unknown as KalshiIndexFile);
  const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50 }, NOW).rows.map((r) => r.ticker.split("-")[0]).sort();
  for (const q of ["philly", "will philly win"]) expect(find(q), q).toEqual(["KXNFLGAME"]);
  for (const q of ["superbowl", "super bowl"]) expect(find(q), q).toEqual(["KXSB"]);
  expect(find("philly zzyzx")).toEqual([]);
});

describe("a day's window", () => {
  const tz = "America/New_York", now = NOW * 1000, noon = 17 * 3_600_000;
  it("is the next such day in the visitor's own zone; today, from now, on the day itself", () => {
    const midnight = now - noon + 5 * 3_600_000;
    expect(timeWindow("sunday", now, tz)).toEqual({ from: midnight + 2 * DAY * 1000, to: midnight + 3 * DAY * 1000 });
    expect(timeWindow("thursday", now, tz)).toEqual({ from: midnight + 6 * DAY * 1000, to: midnight + 7 * DAY * 1000 });
    expect(timeWindow("friday", now, tz)).toEqual({ from: now, to: midnight + DAY * 1000 });
  });
  it("says what it did", () => {
    expect(parse("eagles this sunday").chips.map((c) => c.label)).toEqual(["Eagles", "Closes Sunday"]);
    expect(parse("tnf")).toMatchObject({ topics: ["sports.nfl"], chips: [{ label: "NFL, Thursday", raw: "tnf" }] });
  });
});
