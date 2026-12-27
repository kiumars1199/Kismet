// Dec 27: on the Parlay page "chiefs broncos over" led with players' yards, and with 8 bets a game the total could be missing. In Check a bet spreads
// ("wins by over 6.5") came between the totals.
import { expect, it, vi } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384, E = "26DEC27DENKC", g = "Denver vs Kansas City";
const row = (t: string, title: string, sub: string, ask = 42) => [t, title, sub, "sports.nfl", t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000, NOW + 20_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row(`KXNFLGAME-${E}-DEN`, g, "Denver"), row(`KXNFLGAME-${E}-KC`, g, "Kansas City", 60),
  ...[3, 7, 10].map((n) => row(`KXNFLSPREAD-${E}-KC${n}`, `${g}: Spread`, `Kansas City wins by over ${n - 0.5} points`)),
  ...([[41, 70], [44, 61], [47, 52], [50, 43]] as const).map(([n, ask]) => row(`KXNFLTOTAL-${E}-${n}`, `${g}: Total Points`, `Over ${n - 0.5} points scored`, ask)),
  ...[200, 225, 250, 275, 300, 325, 350, 375, 400].map((n) => row(`KXNFLPASSYDS-${E}-KCPMAHOMES15-${n}`, `${g}: Passing Yards`, `Patrick Mahomes: ${n}+`)),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const parlay = (q: string) => searchParlayBets(base, q, ks).map((b) => b.title.split(": ").at(-1));
const check = (q: string) => kalshiWordHits(ks, q).map((h) => `${h.id.replace(/^.*KXNFL/, "").replace(`-${E}`, "")}/${h.side_index}`);

it("Parlay: over or under with no line starts with the game's totals, the main one first", () => {
  expect(parlay("chiefs broncos over").slice(0, 4)).toEqual(["47 or more points", "50 or more points", "44 or more points", "41 or more points"]);
  expect(parlay("chiefs broncos under").slice(0, 2)).toEqual(["46 or fewer points", "49 or fewer points"]);
  expect(parlay("chiefs broncos o/u").slice(0, 2)).toEqual(["47 or more points", "46 or fewer points"]);
});

it("Check a bet: the four it shows are all totals", () => {
  expect(check("chiefs broncos over")).toEqual(["TOTAL-47/0", "TOTAL-50/0", "TOTAL-44/0", "TOTAL-41/0"]);
  expect(check("broncos under")).toEqual(["TOTAL-47/1", "TOTAL-50/1", "TOTAL-44/1", "TOTAL-41/1"]);
});

it("a player's over, and one team over another, are as they were", () => {
  expect(parlay("mahomes over")[0]).toMatch(/^Patrick Mahomes, \d+ or more/);
  expect(check("chiefs over broncos")[0]).toBe("GAME-KC/0");
});
