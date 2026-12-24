// The daily-limit card said "you've used it" and not when the next free check comes (Dec 24). The count is per UTC day.
import { describe, expect, it } from "vitest";
import { hoursToNextCheck, nextCheckText } from "@/lib/check/next-check";

const at = (iso: string) => Date.parse(iso);

describe("when the next free check opens", () => {
  it("hours to the next UTC midnight, rounded up, never 0", () => {
    expect(hoursToNextCheck(at("2026-12-24T00:00:00Z"))).toBe(24);
    expect(hoursToNextCheck(at("2026-12-24T06:30:00Z"))).toBe(18);
    expect(hoursToNextCheck(at("2026-12-24T22:59:59Z"))).toBe(2);
    expect(hoursToNextCheck(at("2026-12-24T23:00:00Z"))).toBe(1);
    expect(hoursToNextCheck(at("2026-12-24T23:59:59Z"))).toBe(1);
    expect(hoursToNextCheck(at("2026-12-31T23:30:00Z"))).toBe(1);   // across the year's end
  });
  it("the card's line", () => {
    expect(nextCheckText(at("2026-12-24T19:10:00Z"))).toBe("Your next free check opens in about 5 hours.");
    expect(nextCheckText(at("2026-12-24T23:20:00Z"))).toBe("Your next free check opens within the hour.");
  });
  it("never promises it sooner than it comes", () => {
    for (const t of ["2026-12-24T01:01:00Z", "2026-12-24T12:00:01Z", "2026-12-24T21:45:00Z"]) {
      const now = at(t), next = Date.UTC(2026, 11, 25);
      expect(now + hoursToNextCheck(now) * 3_600_000).toBeGreaterThanOrEqual(next);
    }
  });
});
