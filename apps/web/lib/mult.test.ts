import { describe, expect, it } from "vitest";
import { legLine } from "@/lib/check/combo";
import { paysAfterFee } from "@/lib/check/pays";
import { kalshiFee } from "@/lib/kalshiId";
import { kalshiPaysText } from "@/lib/kalshiHome";
import { hitPays } from "./mult";
import { legPaysText } from "./parlay";

// Dec 27: a Kalshi bet at 99.5% said "pays 1.004x" on its card and "1.00x" in My bets, Add a bet, My list's search and the parlay page; a long shot said
// "20.83x" on its card and "20.8x" on Check a bet.
describe("a Kalshi bet pays the same on every page", () => {
  it.each([0.03, 0.045, 0.5, 0.637, 0.99, 0.995, 0.999])("at %s", (ask) => {
    const fee = kalshiFee(ask), pays = 1 / (ask + fee), card = kalshiPaysText(ask);
    expect(hitPays({ id: "kalshi:KX-1", pays })).toBe(card);
    expect(paysAfterFee(pays, "kalshi:KX-1")).toBe(card);
    expect(legPaysText({ market_id: "kalshi:KX-1", kalshi_ticker: "KX-1", ask, fee })).toBe(card);
    expect(legLine({ outcome: "Yes", price: ask, marketId: "kalshi:KX-1" }, { ask, fee, winProb: null } as never)).toContain(`pays ${card}`);
  });
  it("any other bet keeps its own card's text", () => {
    expect(hitPays({ id: "m1", pays: 20.83 })).toBe("20.8x");
    expect(paysAfterFee(20.83, "m1")).toBe("20.8x");
    expect(hitPays({ id: "m1", pays: null })).toBe("—");
  });
});
