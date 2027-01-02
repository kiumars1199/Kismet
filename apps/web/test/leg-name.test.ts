// Dec 24: a saved parlay bet that was no longer listed was named without its sport, and a soccer game's goals read "5 or more points".
import { describe, expect, it } from "vitest";
import { fullTitle, loggedTitle } from "@/lib/card";
import { legOf } from "@/lib/combos";
import { legName } from "@/lib/legName";

const m = { id: "6654461", question: "Singapore vs. Brazil: O/U 4.5", event: "Singapore vs. Brazil - More Markets", event_id: "e", url: "u", niche: "soccer" };
const s = { side_index: 0, outcome: "Over", ask: 0.65, fee: 0.01, win_prob: 0.7, win_prob_low: 0.68 } as never;

describe("a parlay bet's name", () => {
  it("a leg keeps the sport, so a gone bet is still named in goals", () => expect(legName(legOf(m, s))).toBe("Singapore vs Brazil: 5 or more goals"));
  it("a leg saved before that names no unit", () => expect(legName({ ...legOf(m, s), niche: undefined })).toBe("Singapore vs Brazil: over 4.5"));
  it("a Polymarket bet that Kalshi lists too keeps the plain name; a Kalshi bet has Kalshi's", () => {
    expect(legName(legOf({ ...m, kalshi_ticker: "KXSOCCER-1" }, s))).toBe("Singapore vs Brazil: 5 or more goals");
    expect(legName({ ...legOf(m, s), market_id: "kalshi:KXNBAGAME-1-UTA", question: "Denver at Utah: Utah", outcome: "Yes" })).not.toContain("O/U");
  });
});

describe("a bet named without its sport never guesses the unit", () => {
  it.each([["O/U 4.5", "Under", 1, "Singapore vs Brazil: under 4.5"], ["Brazil O/U 2.5", "Over", 0, "Brazil to score over 2.5 (vs Singapore)"]] as const)("%s", (q, outcome, side, name) =>
    expect(loggedTitle(`Singapore vs. Brazil: ${q}`, outcome, side, null)).toBe(name));
  it("a spread too", () => expect(fullTitle({ question: "Spread: Denmark (-1.5)", event: "Denmark vs. Norway", category: "", niche: "", market_type: "" } as never, { outcome: "Denmark", side_index: 0 } as never)).toBe("Denmark to win by 2 or more (vs Norway)"));
});
