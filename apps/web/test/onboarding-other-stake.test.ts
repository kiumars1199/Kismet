// Onboarding's "Other $" box. "7.50" used to become 750 (every digit kept, the point dropped), Dec 27. The helper is applied to the
// box's whole text on every key, so the tests type a key at a time, the way the box sees it.
import { describe, expect, it } from "vitest";
import { otherStakeText, otherStakeUsd } from "@/lib/onboarding/other-stake";

/** Type into the box one key at a time: each key lands on what the box showed after the key before. */
const type = (keys: string) => [...keys].reduce((shown, k) => otherStakeText(shown + k), "");

describe("the Other $ box", () => {
  it.each([
    ["7.50", "7.50", 7.5], ["7.5", "7.5", 7.5], ["7.", "7.", 7], ["12.99", "12.99", 12.99], ["40", "40", 40], ["0.50", "0.50", 0.5],
    [".50", ".50", 0.5], ["1,000", "1000", 1000], ["$75", "75", 75], ["1,000.00", "1000.00", 1000], ["7.509", "7.50", 7.5],
    ["7.5.0", "7.50", 7.5], ["1234567", "123456", 123456], ["1234567.891", "123456.89", 123456.89],
  ])("%j typed a key at a time shows %j and is $%d", (keys, shown, usd) => {
    expect(type(keys)).toBe(shown);
    expect(otherStakeUsd(type(keys))).toBe(usd);
  });
  // a phone set to a region that writes 7,50: its number pad has a comma and no point
  it.each([["7,50", "7,50", 7.5], ["7,5", "7,5", 7.5], ["12,", "12,", 12], [",50", ",50", 0.5], ["10,000", "10000", 10000], ["1,250,000", "125000", 125000]])(
    "%j typed a key at a time shows %j and is $%d", (keys, shown, usd) => {
      expect(type(keys)).toBe(shown);
      expect(otherStakeUsd(type(keys))).toBe(usd);
    });
  it("7.50 never passes through 75 or 750 on the way", () => {
    const seen = ["7", "7.", "7.5", "7.50"].map((k) => otherStakeUsd(type(k)));
    expect(seen).toEqual([7, 7, 7.5, 7.5]);
  });
  it.each(["", ".", ",", "abc", "0", "0.00"])("%j is no amount: nothing is saved", (keys) => expect(otherStakeUsd(type(keys))).toBe(0));
  it("a paste is read the same way", () => {
    expect(otherStakeText("$1,250.50")).toBe("1250.50");
    expect(otherStakeText(" 20 ")).toBe("20");
  });
});

// Jan 2: "1.000,50" (a thousands point and a decimal comma) was saved as a $1.00 usual bet.
it.each([["1.000,50", "1000,50", 1000.5], ["2.500,5", "2500,5", 2500.5], ["12.345,", "12345,", 12345], ["1,000.50", "1000.50", 1000.5], ["7,50", "7,50", 7.5], ["1,000", "1000", 1000], ["7.50", "7.50", 7.5]])(
  "%s shows as %s and is $%s", (typed, shown, usd) => {
    expect(otherStakeText(typed)).toBe(shown);
    expect(otherStakeUsd(otherStakeText(typed))).toBe(usd);
  });

it("typed a key at a time, the box already stopped at 1.00 and the comma changes nothing (no silent $100.50)", () => {
  let box = "";
  for (const key of "1.000,50") box = otherStakeText(box + key);
  expect(box).toBe("1.00");
});
