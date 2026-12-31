// Dec 30: Kalshi calls football's award "MVP Winner?", so a card, a parlay or an alert said "MVP: Brock Purdy to win", with basketball's open too.
import { expect, it } from "vitest";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { kalshiTitle } from "@/lib/kalshiHome";
import { plainTeams } from "@/lib/kalshiTeams";

it("football's MVP says NFL, every other award stays as Kalshi writes it", () => {
  expect(kalshiTitle(plainTeams("MVP Winner?", "KXNFLMVP-27-BPUR"), plainTeams("Brock Purdy", "KXNFLMVP-27-BPUR"))).toBe("NFL MVP: Brock Purdy to win");
  expect(plainTeams("NFL MVP Winner?", "KXNFLMVP-27-BPUR")).toBe("NFL MVP Winner?");
  expect(plainTeams("Pro Basketball MVP Winner", "KXNBAMVP-27-LDONCIC77")).toBe("Pro Basketball MVP Winner");
  expect(plainTeams("Pro Football Championship MVP", "KXNFLSBMVP-27-PMAH")).toBe("Pro Football Championship MVP");
});
it("every page reads it from the same list", () => {
  const ix = indexFromFile({ meta: { fetched_at: 1_798_600_000 }, rows: [["KXNFLMVP-27-BPUR", "MVP Winner?", "Brock Purdy", "sports.nfl", "KXNFLMVP", 65, 66, 66, 500, 1_839_000_000, 1_805_000_000]] } as never);
  expect(JSON.stringify(ix)).toContain("NFL MVP Winner?");
});
