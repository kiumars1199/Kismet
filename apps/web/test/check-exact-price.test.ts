import { expect, it } from "vitest";
import { effectivePrice, fillText } from "@/lib/check/price";
import { kalshiPct } from "@/lib/kalshiHome";

// Dec 27: a bet at 96.5% on Kalshi read "97" in Check a bet's Price box and "97%" above it, while its own page said 96.5%.
it.each([0.044, 0.055, 0.637, 0.939, 0.965, 0.68])("Check a bet shows %s as Kalshi does, and counts it as the market's own price", (ask) => {
  expect(`${fillText(ask)}%`).toBe(kalshiPct(ask));
  expect(effectivePrice(fillText(ask), ask)).toEqual({ price: ask, fromMarket: true });
});
it("a whole percent typed over it is the typed price", () => {
  expect(effectivePrice("97", 0.965)).toEqual({ price: 0.97, fromMarket: false });
});
