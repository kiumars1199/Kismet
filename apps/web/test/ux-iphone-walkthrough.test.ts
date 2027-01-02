// iPhone walkthrough (Dec 12): numbers that read the same everywhere.
import { describe, expect, it } from "vitest";
import { cash } from "@/lib/format";
import { ageWords, kalshiAgeNote } from "@/lib/kalshiHome";
import type { Side } from "@/lib/types";

describe("cash: My bets' stake → payout line, to the cent like the gain next to it", () => {
  it("keeps cents over $100 (money() rounds them away: '$100 → $145 +$44.74')", () => {
    expect(cash(144.7429)).toBe("$144.74");
    expect(cash(100)).toBe("$100");
    expect(cash(6)).toBe("$6");
    expect(cash(10)).toBe("$10");
    expect(cash(1234.5)).toBe("$1,234.50");
    expect(cash(-12.345)).toBe("−$12.35");
    expect(cash(-0.001)).toBe("$0");
    expect(cash(null)).toBe("—");
  });
});

describe("Kalshi quote age: never '544 h old'", () => {
  it("words the age in min, h, then days", () => {
    expect(ageWords(12 * 60)).toBe("12 min");
    expect(ageWords(119 * 60)).toBe("119 min");
    expect(ageWords(5 * 3600)).toBe("5 h");
    expect(ageWords(47 * 3600 + 59 * 60)).toBe("47 h");
    expect(ageWords(48 * 3600)).toBe("2 days");
    expect(ageWords(544 * 3600)).toBe("22 days");
  });
  it("the Why this bet? line uses it", () => {
    const s = { xvenue: { at: 1_000_000 } } as unknown as Pick<Side, "xvenue">;
    expect(kalshiAgeNote(s, 1_000_000 + 12 * 60)).toBe("Kalshi price 12 min old");
    expect(kalshiAgeNote(s, 1_000_000 + 544 * 3600)).toBe("Kalshi price 22 days old");
  });
});
