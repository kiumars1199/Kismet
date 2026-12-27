// Dec 27: "jets -6.5" in All bets led with New England's bet (the most traded), and "jets -7" with who wins the game.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const g = "New England vs New York Jets";
const row = (t: string, title: string, sub: string, vol: number) => [t, title, sub, "sports.nfl", t.split("-")[0], 40, 42, 41, vol, 2e9, 1.9e9];
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  row("KXNFLGAME-26DEC27NENYJ-NE", g, "New England", 9000), row("KXNFLGAME-26DEC27NENYJ-NYJ", g, "New York Jets", 8000),
  row("KXNFLTOTAL-26DEC27NENYJ-47", `${g}: Total`, "Over 46.5 points scored", 100),
  ...[3, 7, 10].flatMap((n) => [
    row(`KXNFLSPREAD-26DEC27NENYJ-NE${n}`, `${g}: Spread`, `New England wins by over ${n - 0.5} points`, 500 + n),
    row(`KXNFLSPREAD-26DEC27NENYJ-NYJ${n}`, `${g}: Spread`, `New York Jets wins by over ${n - 0.5} points`, 400 + n),
  ]),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, 1).rows.map((r) => r.ticker.split("-")[2]);

it("a spread typed starts with that team's bet at that line, then its nearest ones", () => {
  expect(find("jets -6.5")).toEqual(["NYJ7", "NYJ10", "NYJ3", "NE7"]);
  expect(find("patriots -6.5").slice(0, 3)).toEqual(["NE7", "NE10", "NE3"]);
  expect(find("jets by 7")[0]).toBe("NYJ7");       // "by 7" is over 6.5
  expect(find("jets -7")[0]).toBe("NYJ7");         // no bet at 7: the nearest line
  expect(find("patriots beat jets by 10")[0]).toBe("NE10");
});

it("points taken: the bet on the other team at that line, whose No it is", () => {
  expect(find("jets +6.5")[0]).toBe("NE7");
  expect(find("patriots +3")[0]).toBe("NYJ3");
});

it("a search with no spread, or one that names neither team, is as it was", () => {
  expect(find("jets")).toEqual(["NE", "NYJ", "NE10", "NE7", "NE3", "NYJ10", "NYJ7", "NYJ3", "47"]);
  expect(find("over 46.5")).toEqual(["47"]);
  expect(find("nfl -6.5").slice().sort()).toEqual(["NE7", "NYJ7"]);
});
