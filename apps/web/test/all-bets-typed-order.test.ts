// Dec 30: "biggest payout", "closing soon", "best bets" and "top bets" on All bets found no Kalshi bet, and "nba biggest payout" kept the most traded first.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const H = 3600, NOW = Date.parse("2026-12-30T18:00:00Z") / 1000;
const game = (a: string, b: string, x: string, y: string, h: number, volume: number, ask: number) => [[a, x, ask], [b, y, 102 - ask]].map(([code, label, k]) =>
  [`KXNBAGAME-26DEC30${a}${b}-${code}`, `${x} vs ${y}`, label, "sports.nba", "KXNBAGAME", (k as number) - 1, k, k, volume, NOW + (h + 3) * H, NOW + h * H]);
const rows = [
  ...game("OKC", "MIL", "Oklahoma City", "Milwaukee", 9, 900, 80), ...game("DAL", "MIA", "Dallas", "Miami", 6, 100, 60), ...game("LAL", "HOU", "Los Angeles Lakers", "Houston", 4, 50, 90),
  ["KXOSCARPIC-27-A", "Oscar for Best Picture?", "Sinners", "culture.oscars", "KXOSCARPIC", 40, 42, 42, 700, NOW + 900 * H, null],
];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 } as never, NOW).rows.map((r) => r.ticker.split("-").at(-1));

it("an order typed is the list's order", () => {
  expect(find("nba biggest payout")).toEqual(["HOU", "MIL", "MIA", "DAL", "OKC", "LAL"]);
  expect(find("nba closing soon")).toEqual(["LAL", "HOU", "DAL", "MIA", "OKC", "MIL"]);
  expect(find("nba safest")).toEqual(["LAL", "OKC", "DAL", "MIA", "MIL", "HOU"]);
  expect(find("biggest payout").slice(0, 2)).toEqual(["HOU", "MIL"]);
});
it("words for a list, and no bet's name, list the bets", () => {
  const all = find("bets");
  expect(all).toHaveLength(7);
  for (const q of ["best bets", "top bets", "bet of the day", "most popular", "new bets", "what should i bet on", "good bets", "value bets"]) expect(find(q), q).toEqual(all);
  expect(find("good nba bets")).toHaveLength(6);
});
it("a name stays a name, and what isn't known of these bets still finds none", () => {
  expect(find("best picture")).toEqual(["A"]);
  expect(find("the")).toEqual([]);
  expect(find("nba 15% return")).toEqual([]);
});
