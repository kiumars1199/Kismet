// Dec 27: with Kalshi picked, "chiefs broncos over" led with players' yards and spreads, "chiefs over 45" with who wins, and "mahomes 260 yards" found nothing.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const START = 1_900_000_000;
const row = (t: string, title: string, sub: string, vol: number, ask = 42, start: number | null = START) =>
  [t, title, sub, "sports.nfl", t.split("-")[0], ask - 2, ask, ask - 1, vol, START + 9e5, start];
const game = (code: string, title: string, start: number) => [
  row(`KXNFLGAME-${code}-KC`, title, "Kansas City", 9000, 60, start),
  ...[3, 7].map((n) => row(`KXNFLSPREAD-${code}-KC${n}`, `${title}: Spread`, `Kansas City wins by over ${n - 0.5} points`, 500, 40, start)),
  ...([[41, 70], [44, 58], [47, 49], [50, 35]] as const).map(([n, ask]) => row(`KXNFLTOTAL-${code}-${n}`, `${title}: Total`, `Over ${n - 0.5} points scored`, 100 + n, ask, start)),
  ...[24, 27].map((n) => row(`KXNFLTEAMTOTAL-${code}-KC${n}`, `${title}: Team Total`, `Kansas City over ${n - 0.5} points scored`, 60, 50, start)),
  row(`KXNFL1HTOTAL-${code}-24`, `${title}: 1st Half Total`, "Over 23.5 points scored", 50, 50, start),
  ...[225, 250, 275].map((n) => row(`KXNFLPASSYDS-${code}-KCPMAHOMES15-${n}`, `${title}: Passing Yards`, `Patrick Mahomes: ${n}+`, 700, 50, start)),
];
const D = "26DEC27DENKC", L = "27JAN03KCLV";
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  ...game(L, "Kansas City vs Las Vegas", START + 604_800), ...game(D, "Denver vs Kansas City", START),
  row("KXNFLWINS-KC-27-10", "Kansas City wins this season", "Over 10.5", 3000, 42, null),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50 }, 1).rows.map((r) => r.ticker.replace("KX", "").replace(`-${D}`, ""));

it("over, under or o/u with no line: the game's totals, the main line first", () => {
  for (const q of ["chiefs broncos over", "chiefs broncos under", "chiefs broncos o/u", "chiefs broncos over/under", "over under chiefs broncos", "Chiefs broncos over?"])
    expect(find(q).slice(0, 4), q).toEqual(["NFLTOTAL-47", "NFLTOTAL-44", "NFLTOTAL-50", "NFLTOTAL-41"]);
});

it("one team: its next game's totals before the game after", () => {
  expect(find("chiefs over").slice(0, 5)).toEqual(["NFLTOTAL-47", "NFLTOTAL-44", "NFLTOTAL-50", "NFLTOTAL-41", `NFLTOTAL-${L}-47`]);
});

it("a line Kalshi doesn't have: the nearest ones first, on the total or on the player", () => {
  expect(find("chiefs broncos over 45").slice(0, 2).sort()).toEqual(["NFLTOTAL-44", "NFLTOTAL-47"]);
  expect(find("broncos chiefs under 43.5")[0]).toBe("NFLTOTAL-44");
  expect(find("mahomes broncos 260 yards")).toEqual(["NFLPASSYDS-KCPMAHOMES15-250", "NFLPASSYDS-KCPMAHOMES15-275", "NFLPASSYDS-KCPMAHOMES15-225"]);
});

it("a line Kalshi has is found alone, and a half or a team's own total stays what was asked", () => {
  expect(find("chiefs broncos over 46.5")).toEqual(["NFLTOTAL-47"]);
  expect(find("chiefs broncos 1st half over")[0]).toBe("NFL1HTOTAL-24");
  expect(find("chiefs broncos team total")[0]).toMatch(/^NFLTEAMTOTAL/);
});

it("other searches are as they were", () => {
  expect(find("chiefs broncos")[0]).toBe("NFLGAME-KC");
  expect(find("chiefs wins this season")).toEqual(["NFLWINS-KC-27-10"]);
  expect(find("chiefs over broncos")[0]).not.toMatch(/^NFLTOTAL/);   // who beats whom, not a total
});
