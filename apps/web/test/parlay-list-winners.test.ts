// Dec 29, real bets: once a game's spreads and totals are open, its likeliest bet is always one at 94%, so every NBA game on the Parlay page was a bet like
// "Philadelphia not to win by 31 or more points", paying 1.06x. Each game shows its favorite now.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { kalshiParlayBets, parlayBets } from "@/lib/data/parlayBets";
import type { Store } from "@/lib/data/store";
import type { KalshiIndexFile } from "@/lib/types";

const NOW = 1_798_366_384;
vi.spyOn(console, "warn").mockImplementation(() => {});   // the small stand-in store has no scan rules
const base = { markets: [], byId: new Map(), meta: { scanned_at: NOW, rule: {} }, model: { nodes: [] }, backtest: {} } as unknown as Store;
const row = (t: string, title: string, sub: string, ask: number, topic = "sports.nba") => [t, title, sub, topic, t.split("-")[0], ask - 2, ask, ask - 1, 500, NOW + 90_000, NOW + 20_000];
const list = (...rows: unknown[]) => kalshiParlayBets(buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as unknown as KalshiIndexFile), base), NOW).map((b) => b.title);

const E = "26DEC27CHIATL", g = "Chicago vs Atlanta";
const lines = [row(`KXNBASPREAD-${E}-CHI31`, `${g}: Spread`, "Chicago wins by over 30.5 points", 7), row(`KXNBATOTAL-${E}-207`, `${g}: Total Points`, "Over 207.5 points", 94)];

it("a game with spreads and totals shows its favorite to win", () => {
  expect(list(...lines, row(`KXNBAGAME-${E}-CHI`, g, "Chicago", 36), row(`KXNBAGAME-${E}-ATL`, g, "Atlanta", 66))).toEqual(["Atlanta to beat Chicago"]);
  expect(list(row(`KXNBAGAME-${E}-ATL`, g, "Atlanta", 66), row(`KXNBAGAME-${E}-CHI`, g, "Chicago", 36), ...lines)).toEqual(["Atlanta to beat Chicago"]);
});

it("soccer: a team to win, never the draw or a team not to", () => {
  const s = "26DEC27FULARS", f = "Fulham vs Arsenal", soccer = "sports.soccer.epl";
  expect(list(row(`KXEPLGAME-${s}-FUL`, f, "Fulham", 32, soccer), row(`KXEPLGAME-${s}-TIE`, f, "Tie", 36, soccer), row(`KXEPLGAME-${s}-ARS`, f, "Arsenal", 34, soccer))).toEqual(["Arsenal to beat Fulham"]);
});

it("a favorite that pays next to nothing, or no such bet: the game's likeliest other bet, as before", () => {
  expect(list(...lines, row(`KXNBAGAME-${E}-CHI`, g, "Chicago", 4), row(`KXNBAGAME-${E}-ATL`, g, "Atlanta", 98))).toEqual(["Chicago vs Atlanta: 208 or more points"]);
  expect(list(...lines)).toEqual(["Chicago vs Atlanta: 208 or more points"]);
});

it("no room for every game: the major leagues' first, then the other sports in turns, likeliest first", () => {
  const games = (series: string, n: number, ask: number, topic: string) => Array.from({ length: n }, (_, i) => row(`${series}-26DEC27AAA${String.fromCharCode(65 + i)}BB-AAA`, `Home ${topic} ${i} vs Away ${topic} ${i}`, `Home ${topic} ${i}`, ask + i / 100, topic));
  const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows: [...games("KXNCAAMBGAME", 12, 90, "sports.ncaab"), ...games("KXT20MATCH", 3, 80, "sports.cricket"), ...games("KXNBAGAME", 4, 52, "sports.nba")] } as unknown as KalshiIndexFile), base);
  const got = parlayBets(base, 8, ks);
  const count = (niche: string) => got.filter((b) => b.leg.niche === niche).length;
  expect([got.length, count("nba"), count("ncaab"), count("cricket")]).toEqual([8, 4, 2, 2]);
  const chances = got.map((b) => b.leg.q_low);
  expect(chances).toEqual([...chances].sort((a, b) => b - a));
});
