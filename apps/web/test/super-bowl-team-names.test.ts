// Dec 30: All bets listed "Pro Football Champion: Los Angeles R" and "New York G". Every game already said Rams and Giants; the Super Bowl's bets didn't.
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { kalshiTitle } from "@/lib/kalshiHome";

const NOW = 1_798_600_000;
const teams: [string, string, string][] = [["LAR", "Los Angeles R", "Los Angeles Rams"], ["LAC", "Los Angeles C", "Los Angeles Chargers"], ["NYG", "New York G", "New York Giants"], ["NYJ", "New York J", "New York Jets"], ["SF", "San Francisco", "San Francisco"]];
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: teams.map(([code, kalshi], i) => [`KXSB-27-${code}`, "Pro Football Champion", kalshi, "sports.nfl", "KXSB", 5, 6, 6, 500 - i, NOW + 40_000_000, NOW + 4_000_000]) } as never);
const names = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20 }, NOW).rows.map((r) => kalshiTitle(r.title, r.subtitle));

it("each team that shares its city is named", () => expect(names("super bowl").sort()).toEqual(teams.map(([, , plain]) => `Pro Football Champion: ${plain}`).sort()));
it.each([["rams super bowl", "Rams"], ["chargers super bowl", "Chargers"], ["giants super bowl", "Giants"], ["jets super bowl", "Jets"]])("%s finds only them", (q, team) => {
  expect(names(q)).toEqual([expect.stringContaining(team)]);
});
