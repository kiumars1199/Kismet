// Dec 24: both checkers named a bet as the exchange writes it ("Singapore vs. Brazil: O/U 4.5", then "Bet Over") while every card says
// "Singapore vs Brazil: 5 or more goals". They now use the cards' own words, for each side.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fullTitle } from "@/lib/card";
import { buildCheck, buildLeg } from "@/lib/check/response";
import { eventLineOver } from "@/lib/format";
import type { StoreMarket } from "@/lib/types";

const all = (JSON.parse(readFileSync("test/fixtures/markets.json", "utf8")) as { markets: StoreMarket[] }).markets;
const m = all.find((x) => x.question === "Singapore vs. Brazil: O/U 4.5")!;

describe("the checkers name a bet in plain words", () => {
  it("the check result has a name for each side", () => {
    const c = buildCheck(m, 0, undefined, 10)!;
    expect(c.sides.map((s) => s.title)).toEqual(["Singapore vs Brazil: 5 or more goals", "Singapore vs Brazil: 4 or fewer goals"]);
    expect(c.market.question).toBe(m.question);   // the exchange's own name stays for My bets, which reads the game from it
  });
  it("a parlay's bet is named for the side picked", () => {
    expect(buildLeg(m, 0)!.market.question).toBe("Singapore vs Brazil: 5 or more goals");
    expect(buildLeg(m, 1)!.market.question).toBe("Singapore vs Brazil: 4 or fewer goals");
  });
  it("no bet in the data is left as an O/U or a Moneyline", () => {
    const left = all.flatMap((x) => x.sides.map((s) => fullTitle(x, s))).filter((t) => /\bO\/U\b|Moneyline/i.test(t));
    expect(left).toEqual([]);
  });
});

describe("the small event line", () => {
  it("goes when the title already names both teams, whatever stands between them", () => {
    expect(eventLineOver("Hornets vs. Lakers", "Lakers to beat Hornets")).toBe("");
    expect(eventLineOver("Singapore vs. Brazil - More Markets", "Singapore vs Brazil: 5 or more goals")).toBe("");
  });
  it("stays when it adds the game", () => expect(eventLineOver("Vikings vs. 49ers", "49ers to win by 15 or more")).toBe("Vikings vs. 49ers"));
});
