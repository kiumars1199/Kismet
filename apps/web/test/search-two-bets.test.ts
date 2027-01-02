// Dec 27: two teams or players typed at once, as for a parlay, found nothing in any search.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { eachOf, inTurns, severalAsked } from "@/lib/check/several";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, niche = "sports.nfl") => [t, title, sub, niche, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000, NOW + 20_000];
const game = (key: string, a: string, ca: string, b: string, cb: string, niche?: string) => [row(`${key}-${ca}`, `${a} vs ${b}`, a, 45, niche), row(`${key}-${cb}`, `${a} vs ${b}`, b, 57, niche)];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  ...game("KXNFLGAME-26DEC27DENKC", "Denver", "DEN", "Kansas City", "KC"), ...game("KXNFLGAME-26DEC27DALMIA", "Dallas", "DAL", "Miami", "MIA"),
  ...game("KXNBAGAME-26DEC27GSWLAL", "Golden State", "GSW", "Los Angeles L", "LAL", "sports.nba"),
  row("KXNFLPASSTDS-26DEC27DENKC-X", "Denver vs Kansas City: Passing Touchdowns", "Patrick Mahomes: 2+", 60), row("KXNFLANYTD-26DEC27DENKC-X", "Denver vs Kansas City: Anytime Touchdown", "Travis Kelce", 40),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {}, search: { slug: () => null, cities: [], find: () => new Map(), entities: () => [] } } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const end = (id: string) => id.split("-").at(-1)!;
const check = (q: string) => kalshiWordHits(ks, q).map((h) => `${end(h.id)}/${h.side_index}`);
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => end(r.ticker));
const parlay = (q: string) => searchParlayBets(base, q, ks).map((b) => `${end(b.leg.market_id)}/${b.leg.side_index}`);

it("finds each team when they play different games", () => {
  for (const q of ["chiefs cowboys", "chiefs and cowboys", "chiefs, cowboys", "chiefs + cowboys", "Chiefs & Cowboys?", "chiefs/cowboys", "chiefs with cowboys", "chiefs w/ cowboys", "chiefs or cowboys", "chiefs cowboys parlay", "kc cowboys"]) {
    expect(check(q), q).toEqual(["KC/0", "DAL/0"]);
    expect(all(q).slice(0, 2), q).toEqual(["KC", "DAL"]);
    expect(parlay(q), q).toEqual(expect.arrayContaining(["KC/0", "DAL/0"]));
  }
  expect(check("chiefs cowboys lakers")).toEqual(["KC/0", "DAL/0", "LAL/0"]);
});

it("finds two players' bets", () => {
  expect(check("mahomes and kelce")).toHaveLength(2);
  expect(parlay("mahomes, kelce").length).toBeGreaterThan(1);
});

it("still finds one game when both teams play in it, and nothing when a word is unknown", () => {
  expect(check("chiefs broncos").slice(0, 2).sort()).toEqual(["DEN/0", "KC/0"]);
  for (const q of ["chiefs and zzzz", "chiefs zzzz", "zzzz qqqq"]) { expect(check(q), q).toEqual([]); expect(all(q), q).toEqual([]); expect(parlay(q), q).toEqual([]); }
});

it("reads at most three searches in one", () => {
  expect(severalAsked("a team, b team, c team, d team")).toBeUndefined();
  for (const q of ["chiefs", "chiefs, over", "points, rebounds", "chiefs points"]) expect(severalAsked(q), q).toBeUndefined();
  expect(severalAsked("chiefs o/u")).toBeUndefined();
  expect(severalAsked("chiefs and lakers win")).toEqual({ parts: ["chiefs", "lakers win"], teams: false, any: false });
  expect(inTurns([[1, 2, 3], [4]])).toEqual([1, 4, 2, 3]);
  expect(eachOf(["ab", "c"], (p) => [p])).toEqual([["ab"], ["c"]]);
  expect(eachOf(["ab", "c"], (p) => (p === "c" ? [] : [p]))).toBeUndefined();
  // Jan 1: "celtics or knicks" on a day the Knicks have no game
  for (const q of ["celtics or knicks", "celtics, knicks", "celtics/knicks"]) expect(severalAsked(q)?.any, q).toBe(true);
  for (const q of ["celtics and knicks", "celtics vs knicks", "celtics knicks"]) expect(severalAsked(q)?.any, q).toBe(false);
  expect(eachOf(["ab", "c"], (p) => (p === "c" ? [] : [p]), true)).toEqual([["ab"]]);
  expect(eachOf(["ab", "c"], () => [], true)).toBeUndefined();
});
