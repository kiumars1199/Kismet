// Dec 29, real bets: "bulls hawks" on the Parlay page gave who wins, then six totals nearly sure to happen ("208 or more points", 94%) and no spread.
// The game's main spread and total (nearest even) come right after who wins now.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { searchParlayBets } from "@/lib/data/parlaySearch";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384, E = "26DEC29CHIATL", g = "Chicago vs Atlanta";
const row = (t: string, title: string, sub: string, ask: number) => [t, title, sub, "sports.nba", t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000, NOW + 20_000];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row(`KXNBAGAME-${E}-CHI`, g, "Chicago", 36), row(`KXNBAGAME-${E}-ATL`, g, "Atlanta", 66),
  ...([[1, 63], [5, 51], [6, 47], [12, 29]] as const).map(([n, ask]) => row(`KXNBASPREAD-${E}-ATL${n}`, `${g}: Spread`, `Atlanta wins by over ${n}.5 points`, ask)),
  ...([[207, 94], [209, 93], [211, 91], [231, 56], [233, 51], [235, 47], [257, 9]] as const).map(([n, ask]) => row(`KXNBATOTAL-${E}-${n}`, `${g}: Total Points`, `Over ${n}.5 points`, ask)),
  ...([[10, 67], [15, 34]] as const).map(([n, ask]) => row(`KXNBAPTS-${E}-CHITJONES30-${n}`, `${g}: Points`, `Tre Jones: ${n}+`, ask)),
] } as unknown as KalshiIndexFile);
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const ks = buildKalshiHomeStore(ix, base);
const parlay = (q: string) => searchParlayBets(base, q, ks).map((b) => b.title.split(": ").at(-1));

it("a game: who wins, then its main spread and total, with a player's bet in turn", () => {
  expect(parlay("bulls hawks")).toEqual(["Atlanta to beat Chicago", "Chicago to beat Atlanta",
    "Atlanta to win by 6 or more points", "234 or more points", "Tre Jones, 10 or more points",
    "Atlanta to win by 7 or more points", "233 or fewer points", "Tre Jones, 15 or more points"]);
});

it("a kind of bet: the main line first", () => {
  expect(parlay("nba spreads")[0]).toBe("Atlanta to win by 6 or more points");
  expect(parlay("nba totals").slice(0, 2)).toEqual(["234 or more points", "233 or fewer points"]);
});

it("a player, a typed line and a typed chance are as they were", () => {
  expect(parlay("tre jones")[0]).toBe("Tre Jones, 10 or more points");
  expect(parlay("hawks -1.5")[0]).toBe("Atlanta to win by 2 or more points");
  expect(parlay("bulls hawks over 90%")[0]).toBe("208 or more points");
});
