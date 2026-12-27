// Dec 27: "underdogs" on the Parlay page began with the favorite and listed totals; "over 60%" also listed the 42% side of each bet it found.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
const row = (t: string, title: string, sub: string, ask: number, niche = "sports.nfl", h = 0) => [t, title, sub, niche, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000 + h * 3600, NOW + 20_000 + h * 3600];
const E = "26DEC27DENKC", g = "Denver vs Kansas City", S = "26DEC27ARSCHE", s = "Arsenal vs Chelsea";
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row(`KXNFLGAME-${E}-DEN`, g, "Denver", 42), row(`KXNFLGAME-${E}-KC`, g, "Kansas City", 60),
  row(`KXNFLTOTAL-${E}-47`, `${g}: Total Points`, "Over 46.5 points scored", 52),
  // more props than the 200 bets a search reads, in the game that closes first
  ...Array.from({ length: 230 }, (_, n) => row(`KXNFLPASSYDS-${E}-KCPMAHOMES15-${n + 100}`, `${g}: Passing Yards`, `Patrick Mahomes: ${n + 100}+`, 42)),
  row(`KXEPLGAME-${S}-ARS`, s, "Arsenal", 50, "sports.soccer", 5), row(`KXEPLGAME-${S}-CHE`, s, "Chelsea", 25, "sports.soccer", 5), row(`KXEPLGAME-${S}-TIE`, s, "Tie", 28, "sports.soccer", 5),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const bets = (q: string) => searchParlayBets(base, q, ks), titles = (q: string) => bets(q).map((b) => b.title);

it("favorites and underdogs are teams to win, one kind only", () => {
  expect(titles("favorites")).toEqual([expect.stringMatching(/^Kansas City to beat/), expect.stringMatching(/^Arsenal/)]);
  expect(titles("underdogs")).toEqual([expect.stringMatching(/^Denver to beat/), expect.stringMatching(/^Chelsea/)]);
  expect(titles("nfl underdogs")).toEqual([expect.stringMatching(/^Denver to beat/)]);
});

it("a chance typed holds for every side listed", () => {
  const over = bets("nfl over 55%"), under = bets("nfl under 45%");
  expect(over.length).toBeGreaterThan(0); expect(under.length).toBeGreaterThan(0);
  expect(over.every((b) => b.leg.ask >= 0.55)).toBe(true);
  expect(under.every((b) => b.leg.ask <= 0.45)).toBe(true);
});

it("long shots and sportsbook odds find the less likely side", () => {
  expect(titles("arsenal long shots")).toEqual([expect.stringMatching(/a draw$/), expect.stringMatching(/^Chelsea/)]);
  const plus = bets("nfl +150");
  expect(plus.map((b) => b.title)).toContainEqual(expect.stringMatching(/^Denver to beat/));
  expect(plus.every((b) => b.leg.ask < 0.5)).toBe(true);
});

it("a search without either still lists both teams", () => {
  expect(titles("denver kansas city").slice(0, 2).map((t) => t.split(" to beat")[0]).sort()).toEqual(["Denver", "Kansas City"]);
});
