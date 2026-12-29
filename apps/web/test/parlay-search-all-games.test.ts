// Dec 29: Parlay's search looked at the first 200 bets found. One NBA game has more than that once its players' bets are open, so "nba tonight" offered
// one or two games of nine, and a game's own winner could be past the 200 too.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { SEARCH_GAMES, SEARCH_PER_GAME, searchParlayBets } from "@/lib/data/parlaySearch";
import { buildStore } from "@/lib/data/store";

const NOW = Date.parse("2026-12-29T15:00:00Z") / 1000;
beforeAll(() => { vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });

const GAMES: [string, string, string, string][] = [["ATL", "CHI", "Atlanta", "Chicago"], ["IND", "LAC", "Indiana", "Los Angeles Clippers"], ["CHA", "ORL", "Charlotte", "Orlando"], ["DAL", "MIA", "Dallas", "Miami"], ["OKC", "MIL", "Oklahoma City", "Milwaukee"],
  ["MEM", "SAS", "Memphis", "San Antonio"], ["POR", "BKN", "Portland", "Brooklyn"], ["SAC", "PHI", "Sacramento", "Philadelphia"], ["LAL", "HOU", "Los Angeles Lakers", "Houston"]];
const rows = GAMES.flatMap(([a, b, x, y], g) => {
  const start = NOW + (8 + g / 4) * 3600, day = `26DEC29${b}${a}`, title = `${y} vs ${x}`;
  const at = (series: string, code: string, t: string, label: string, ask: number, volume: number) => [`${series}-${day}-${code}`, t, label, "sports.nba", series, ask - 1, ask, ask, volume, start + 9000, start];
  return [
    ...Array.from({ length: 60 }, (_, i) => [15, 20, 25, 30].map((n) => at("KXNBAPTS", `${a}P${i}N${n}`, `${title}: Points`, `Player ${String.fromCharCode(65 + (i % 26))}${i}: ${n}+`, 45, 5000))).flat(),
    at("KXNBAGAME", a, title, x, 60, 10), at("KXNBAGAME", b, title, y, 42, 10),
  ];
});
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));

it("a sport's search offers its next games, each with who wins first", () => {
  for (const q of ["nba", "nba tonight"]) {
    const bets = searchParlayBets(ks, q, ks), games = [...new Set(bets.map((b) => b.game))];
    expect(games, q).toHaveLength(SEARCH_GAMES);
    for (const [i, g] of games.entries()) {
      const of = bets.filter((b) => b.game === g);
      expect(of, q).toHaveLength(SEARCH_PER_GAME);
      expect(of.slice(0, 2).map((b) => b.title), q).toEqual([`${GAMES[i]![2]} to beat ${GAMES[i]![3]}`, `${GAMES[i]![3]} to beat ${GAMES[i]![2]}`]);
    }
  }
});

it("a team's search starts with its game's winner, however many bets the game has", () => {
  expect(searchParlayBets(ks, "lakers", ks)[0]!.title).toBe("Los Angeles Lakers to beat Houston");
});
