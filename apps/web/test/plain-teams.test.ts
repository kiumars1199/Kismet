// Dec 25: the front page read "Philadelphia vs Los Angeles L". Kalshi's letter for a city with two teams means nothing to most people.
import { describe, expect, it } from "vitest";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { kalshiTitle } from "@/lib/kalshiHome";
import { plainTeams } from "@/lib/kalshiTeams";
import type { KalshiIndexFile } from "@/lib/types";

describe("teams of a shared city", () => {
  it("are named, per league; everything else stays Kalshi's own", () => {
    for (const [ticker, from, to] of [
      ["KXNBAGAME-26DEC25PHILAL-LAL", "Philadelphia vs Los Angeles L", "Philadelphia vs Los Angeles Lakers"],
      ["KXNBASPREAD-26DEC25LACLAL-LAC4", "Los Angeles C wins by over 4.5 Points vs Los Angeles L", "Los Angeles Clippers wins by over 4.5 Points vs Los Angeles Lakers"],
      ["KXNFLGAME-26DEC27LACLAR-LAC", "Los Angeles C at Los Angeles R Winner?", "Los Angeles Chargers at Los Angeles Rams Winner?"],
      ["KXNFLTOTAL-26DEC27NYGNYJ-T40", "New York G vs New York J: Total Points", "New York Giants vs New York Jets: Total Points"],
      ["KXNHLGAME-26DEC27NYRNYI-NYI", "New York R vs New York I", "New York Rangers vs New York Islanders"],
      ["KXMLBGAME-27APR01CWSCHC-CWS", "Chicago WS vs Chicago C", "Chicago White Sox vs Chicago Cubs"],
      ["KXNBAGAME-26DEC25MINOKC-MIN", "Minnesota at Oklahoma City", "Minnesota at Oklahoma City"],
      ["KXWNBAGAME-27JUN01NYLLA-NYL", "New York L vs Los Angeles S", "New York L vs Los Angeles S"],   // a league we don't list
      ["KXNBAGAME-X", "New York Knicks Championship", "New York Knicks Championship"],
      ["KXMAYOR-NYC", "New York C council", "New York C council"],
    ] as const) expect(plainTeams(from, ticker)).toBe(to);
  });

  it("the title and the side change together, so the bet still reads as a plain sentence", () => {
    const row = ["KXNBAGAME-26DEC25PHILAL-LAL", "Philadelphia at Los Angeles L", "Los Angeles L", "sports.nba", "KXNBAGAME", 60, 62, 61, 1000, 1_800_000_000, null];
    const ix = indexFromFile({ meta: { fetched_at: 1 }, rows: [row] } as unknown as KalshiIndexFile);
    expect(kalshiTitle(ix.rows[0]![1], ix.rows[0]![2])).toBe("Los Angeles Lakers to beat Philadelphia");
    expect(ix.rows[0]!.slice(3)).toEqual(row.slice(3));   // nothing else moved
    expect(ix.words(0).nick).toContain("lakers");
  });

  // Dec 28, live on the front page: Kalshi's label for one hockey team's total names no unit, and it read "5 or fewer points".
  it("one hockey team's total is in goals; without a ticker no unit is guessed", () => {
    const row = ["KXNHLTEAMTOTAL-26DEC28NSHFLA-FLA6", "Nashville vs Florida: Team Total", "Florida over 5.5", "sports.nhl", "KXNHLTEAMTOTAL", 10, 12, 11, 1000, 1_800_000_000, null];
    const [, q, yes] = indexFromFile({ meta: { fetched_at: 1 }, rows: [row] } as unknown as KalshiIndexFile).rows[0]!;
    expect(kalshiTitle(q, yes)).toBe("Nashville vs Florida: Florida to score 6 or more goals");
    expect(kalshiTitle(q, `Not ${yes}`)).toBe("Nashville vs Florida: Florida to score 5 or fewer goals");
    expect(kalshiTitle("Nashville vs Florida: Team Total", "Not Florida over 5.5")).toBe("Nashville vs Florida: Florida to score 5 or fewer");
    expect(plainTeams("Manchester City over 2.5 goals", "KXEPLTEAMTOTAL-26DEC29EVEMCI-MCI3")).toBe("Manchester City over 2.5 goals");
    expect(plainTeams("Seattle over 3.5 runs", "KXMLBTEAMTOTAL-27APR01SEAHOU-SEA4")).toBe("Seattle over 3.5 runs");   // named already: not twice
    expect(plainTeams("Over 9.5 goals scored", "KXNHLTOTAL-26DEC28EDMWSH-10")).toBe("Over 9.5 goals scored");
  });
});
