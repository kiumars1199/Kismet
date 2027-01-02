// Dec 27: a team's wins in a season ("KXNFLWINS-27KC-11", "Pro Football: Kansas City Total Wins", "11+ wins", as Kalshi's API gives them) could not be found by
// the team's nickname, and "chiefs over 10.5 wins" found nothing or the next game.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import { kalshiNicknames } from "@/lib/kalshiTeams";
import { seasonWins } from "@/lib/search/spelling";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, starts: number | null = null) => [t, title, sub, "sports.nfl", t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 900_000, starts];
const wins = (code: string, city: string, n: number, ask: number) => row(`KXNFLWINS-27${code}-${n}`, `Pro Football: ${city} Total Wins`, `${n}+ wins`, ask);
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNFLGAME-26DEC27DENKC-DEN", "Denver vs Kansas City", "Denver", 42, NOW + 20_000), row("KXNFLGAME-26DEC27DENKC-KC", "Denver vs Kansas City", "Kansas City", 60, NOW + 20_000),
  row("KXNFLTOTAL-26DEC27DENKC-47", "Denver vs Kansas City: Total Points", "Over 46.5 points scored", 52, NOW + 20_000),
  wins("KC", "Kansas City", 9, 90), wins("KC", "Kansas City", 11, 60), wins("KC", "Kansas City", 12, 40), wins("DEN", "Denver", 11, 30),
  row("KXNFLPLAYOFF-27-KC", "Pro Football Playoff Qualifiers", "Kansas City", 80), row("KXNFLAFCWEST-27-KC", "AFC West Division Winner", "Kansas City", 60),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {}, search: { slug: () => null, cities: [], find: () => new Map(), entities: () => [] } } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const short = (id: string) => id.split("-").slice(1).join("-");
const check = (q: string) => kalshiWordHits(ks, q).map((h) => `${short(h.id.split(":")[1]!)}/${h.side_index}`);
const parlay = (q: string) => searchParlayBets(base, q, ks).map((b) => `${short(b.leg.market_id.split(":")[1]!)}/${b.leg.side_index}`);
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => short(r.ticker));

it("finds a team's wins in the season", () => {
  for (const q of ["chiefs win total", "chiefs season wins", "chiefs wins this season", "chiefs total wins"]) {
    for (const found of [check(q), parlay(q), all(q)]) { expect(found.length, q).toBeGreaterThan(2); expect(found.every((id) => id.startsWith("27KC-")), q).toBe(true); }
  }
});

it("finds them on Today too, for a team and for the league", () => {
  const today = (q: string) => apply(ks, FilterState.parse({ q })).rows.map((r) => short(r.market.id));
  for (const q of ["chiefs win total", "chiefs win totals", "chiefs total wins", "chiefs season wins", "chiefs wins this season", "how many wins will the chiefs have"]) {
    expect(today(q).length, q).toBeGreaterThan(1);
    expect(today(q).every((id) => id.startsWith("27KC-")), q).toBe(true);
  }
  for (const q of ["nfl win totals", "win totals", "total wins"]) expect(new Set(today(q).map((id) => id.split("-")[0])), q).toEqual(new Set(["27KC", "27DEN"]));
  expect(today("chiefs total")).toEqual(["26DEC27DENKC-47"]);   // a game's points, as before
});

it("finds the number of wins typed, on the side typed", () => {
  for (const q of ["chiefs over 10.5 wins", "chiefs 11+ wins", "chiefs win total over 10.5"]) {
    expect(check(q)[0], q).toBe("27KC-11/0");
    expect(parlay(q)[0], q).toBe("27KC-11/0");
    expect(all(q)[0], q).toBe("27KC-11");
  }
  expect(check("chiefs under 10.5 wins")[0]).toBe("27KC-11/1");
  expect(parlay("chiefs under 10.5 wins")[0]).toBe("27KC-11/1");
});

it("still reads a game's words as the game", () => {
  for (const q of ["chiefs win", "chiefs wins"]) { expect(check(q)[0], q).toBe("26DEC27DENKC-KC/0"); expect(all(q)[0], q).toBe("26DEC27DENKC-KC"); }
  expect(check("chiefs total")[0]).toMatch(/^26DEC27DENKC-47/);
  expect(all("chiefs total")[0]).toBe("26DEC27DENKC-47");
});

it("finds the playoffs and the division", () => {
  for (const [q, id] of [["chiefs make the playoffs", "27-KC"], ["chiefs win the division", "27-KC"]] as const) { expect(check(q), q).toEqual([`${id}/0`]); expect(all(q), q).toEqual([id]); }
});

it("knows those searches and tickers from others", () => {
  for (const q of ["chiefs win", "10 wins", "wins above replacement", "chiefs total points"]) expect(seasonWins(q), q).toBe(q);
  expect(kalshiNicknames("KXNFLWINS-27KC-11")).toEqual(["seasonwins", "chiefs", "kc"]);
  expect(kalshiNicknames("KXNCAAFWINS-27OSU-9")).toEqual(["seasonwins"]);
});
