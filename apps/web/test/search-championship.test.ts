// Dec 27: "lakers championship" and "chiefs title" found nothing: Kalshi's title says "Champion".
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { alsoTyped } from "@/lib/search/spelling";

const row = (t: string, title: string, sub: string, topic: string) => [t, title, sub, topic, t.split("-")[0], 40, 42, 41, 100, 2e9, null];
const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [
  row("KXNBA-27-LAL", "Pro Basketball Champion", "Los Angeles L", "sports.nba"),
  row("KXNBA-27-BOS", "Pro Basketball Champion", "Boston", "sports.nba"),
  row("KXNFLAFCCHAMP-26-KC", "American Football Conference Champion", "Kansas City", "sports.nfl"),
  row("KXNFLNFCCHAMP-26-PHI", "National Football Conference Champion", "Philadelphia", "sports.nfl"),
  row("KXNCAAF-27-OSU", "NCAAF Championship", "Ohio St.", "sports.cfb"),
  row("KXUCL-26-ARS", "UEFA Champions League", "Arsenal", "sports.soccer.ucl"),
] } as never);
const find = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, 1).rows.map((r) => r.ticker);

it("championship and title find a bet on who will be champion", () => {
  for (const q of ["lakers championship", "lakers title", "lakers win nba championship", "lakers champion"]) expect(find(q), q).toEqual(["KXNBA-27-LAL"]);
  expect(find("afc championship")).toEqual(["KXNFLAFCCHAMP-26-KC"]);
  expect(find("chiefs afc title game")).toEqual(["KXNFLAFCCHAMP-26-KC"]);
  expect(find("nfc championship")).toEqual(["KXNFLNFCCHAMP-26-PHI"]);
  expect(find("national championship")).toEqual(["KXNCAAF-27-OSU"]);
});

it("the Champions League is not a title of its own", () => {
  expect(alsoTyped("UEFA Champions League")).toEqual([]);
  expect(find("arsenal title")).toEqual([]);
});
