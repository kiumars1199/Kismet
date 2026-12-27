// Dec 27: a phone's number pad has a comma and no dot in many countries; "Check a bet" dropped it, so a price of "62,5" was 625.
import { expect, it } from "vitest";
import { effectivePrice, numberChars, typedNumber } from "@/lib/check/price";

it.each([["62,5", 62.5], ["62.5", 62.5], ["1,000", 1000], ["1,250.50", 1250.5], ["12,345,678", 12_345_678], ["10", 10], [" 7 ", 7]])("'%s' is %d", (text, n) => {
  expect(typedNumber(text)).toBe(n);
});
it("nothing or nonsense is no number", () => {
  for (const text of ["", " ", "1.2.3", "1,2,3"]) expect(typedNumber(text), text).toBeNaN();
});
it("the boxes keep the comma, and the price reads it", () => {
  expect(numberChars("$62,5%")).toBe("62,5");
  expect(effectivePrice("62,5", null)).toEqual({ price: 0.625, fromMarket: false });
});
