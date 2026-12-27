// Dec 27: with Kalshi picked, "cheifs" and "patroits" found nothing, though Kismet's other searches forgive them; "steelers cover" found
// nothing; "chiefs ml" led with the Super Bowl.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const rows: unknown[] = [];
const row = (t: string, title: string, sub: string, vol: number, ask: number, topic = "sports.nfl", start: number | null = 1.9e9) => rows.push([t, title, sub, topic, t.split("-")[0], ask - 2, ask, ask, vol, 2e9, start]);
const game = (c: string, a: [string, string], b: [string, string]) => {
  const g = `${a[1]} vs ${b[1]}`;
  row(`KXNFLGAME-${c}-${a[0]}`, g, a[1], 900, 55); row(`KXNFLGAME-${c}-${b[0]}`, g, b[1], 800, 47);
  for (const [n, p] of [[3, 48], [7, 30]] as const) for (const t of [a, b]) row(`KXNFLSPREAD-${c}-${t[0]}${n}`, `${g}: Spread`, `${t[1]} wins by over ${n - 0.5} points`, 100 + n, p);
};
game("26DEC27KCDEN", ["KC", "Kansas City"], ["DEN", "Denver"]);
game("26DEC27NENYJ", ["NE", "New England"], ["NYJ", "New York Jets"]);
game("26DEC27CARPIT", ["CAR", "Carolina"], ["PIT", "Pittsburgh"]);
row("KXSB-27-KC", "Pro Football Championship winner", "Kansas City", 99999, 12, "sports.nfl", null);
row("KXNFLPASSYDS-26DEC27KCDEN-KCPMAHOMES15-250", "Kansas City vs Denver: Passing Yards", "Patrick Mahomes: 250+", 400, 52);
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50 }, 1).rows.map((r) => r.ticker.replace(/^KX/, "").replace(/26DEC27\w+-/, ""));

it("a slip in a name finds what the right spelling finds", () => {
  for (const [slip, right] of [["cheifs", "chiefs"], ["patroits", "patriots"], ["mahommes", "mahomes"], ["pittsburg steelers", "pittsburgh steelers"], ["cheifs broncos", "chiefs broncos"], ["cheifs ml", "chiefs ml"], ["patroits -6.5", "patriots -6.5"]] as const) {
    expect(find(right).length, right).toBeGreaterThan(0);
    expect(find(slip), slip).toEqual(find(right));
  }
});
it("a name no bet is near still finds nothing", () => {
  expect(find("beyonce")).toEqual([]);
  expect(find("cheifs beyonce")).toEqual([]);
  expect(find("jest")).toEqual([]);   // four letters: too short to guess at
});
it("\"cover\" is that team's spreads, the one nearest even first", () => {
  expect(find("steelers cover")).toEqual(["NFLSPREAD-PIT3", "NFLSPREAD-PIT7"]);
  expect(find("will the steelers cover the spread?")).toEqual(["NFLSPREAD-PIT3", "NFLSPREAD-PIT7"]);
});
it("\"ml\" is who wins the game", () => {
  expect(find("chiefs ml")).toEqual(["NFLGAME-KC", "NFLGAME-DEN"]);
  expect(find("chiefs moneyline")).toEqual(["NFLGAME-KC", "NFLGAME-DEN"]);
  expect(find("chiefs")[0]).toBe("SB-27-KC");   // no kind of bet named: most traded first, as before
});
