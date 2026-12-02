import { describe, expect, it } from "vitest";
import { noPicks } from "./zeroPicks";

describe("noPicks: the scan flagged no Best bet at all", () => {
  it("true when tiers is there and best is 0 or missing", () => {
    expect(noPicks({ tiers: { best: 0, edge: 12 } } as never)).toBe(true);
    expect(noPicks({ tiers: { edge: 5 } } as never)).toBe(true);
    expect(noPicks({ tiers: {} })).toBe(true);
  });
  it("false with any Best bet, or when the scan has no tiers (older files: unknown)", () => {
    expect(noPicks({ tiers: { best: 3, edge: 0 } } as never)).toBe(false);
    expect(noPicks({})).toBe(false);
    expect(noPicks(null)).toBe(false);
    expect(noPicks(undefined)).toBe(false);
  });
});
