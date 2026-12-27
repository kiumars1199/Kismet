import { expect, it } from "vitest";
import { allOnKalshi, legChance, legChanceFrom, multiplyLine } from "@/lib/combos";
import { kalshiPct } from "@/lib/kalshiHome";

// Dec 27: on the Parlay page a Kalshi bet at 96.5% read "97% chance", and "Why this bet?" called it our cautious estimate, a little under its card.
const priced = { market_id: "kalshi:KX-1", ask: 0.965, q_low: 0.965 };
const lined = { market_id: "kalshi:KX-2", ask: 0.62, q_low: 0.641 };
const poly = { market_id: "m1", ask: 0.7, q_low: 0.68 };

it("a leg's chance reads as on its own card", () => {
  expect(legChance(priced)).toBe(kalshiPct(0.965));
  expect(legChance(lined)).toBe("64%");
  expect(legChance(poly)).toBe("68%");
  expect(legChance({ ...poly, q_low: 0.7 })).toBe("70%");
  expect(multiplyLine([priced, lined])).toContain("96.5% × 64% ≈ 62%");
});
it("says where it comes from, and calls it our estimate only when it is", () => {
  expect(legChanceFrom(priced)).toMatch(/Kalshi's own price/);
  expect(legChanceFrom(lined)).toMatch(/sharp sportsbooks/);
  expect(legChanceFrom(poly)).toMatch(/our cautious estimate/);
  expect([allOnKalshi([priced, lined]), allOnKalshi([priced, poly])]).toEqual([true, false]);
});
