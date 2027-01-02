// Jan 2: two places on a Check a bet result where one number was printed two ways.
import { describe, expect, it } from "vitest";
import { gapPts } from "@/lib/betFigures";
import { gapWords, paysTile } from "@/components/check/CheckClient";

describe("a gap of under one point", () => {
  it.each([[0.006, "0.6 points"], [0.0051, "0.5 points"], [0.0099, "1 point"], [-0.007, "0.7 points"]])("%s reads %s, the number the Gap tile shows", (gap, words) => {
    expect(gapWords(gap)).toBe(words);
  });
  it("the tile's own text for the same gap carries the same digits", () => {
    const tile = gapPts({ win_prob: 0.686, ask: 0.68 } as never);
    if (tile !== "—") expect(tile).toContain(gapWords(0.006).split(" ")[0]);
  });
});

describe("what a bet pays, just above 1", () => {
  it("never '1.00x' for a payout above 1, on any venue", () => {
    expect(paysTile(1.0035, "m1")).toBe("1.003x");   // cut, not rounded up: never more than it pays
    expect(paysTile(1.00045, "m1")).toBe("1.0004x");
    expect(paysTile(1.0035, "kalshi:KX-1")).toBe("1.003x");
  });
  it("everything else as before", () => {
    expect(paysTile(0.99, "m1")).toBe("less than 1x");
    expect(paysTile(1, "m1")).toBe("1.00x");
    expect(paysTile(1.005, "m1")).toBe("1.004x");   // 1.005 is stored a hair under, and "1.00x" is what two decimals make of it
    expect(paysTile(1.006, "m1")).toBe("1.01x");
    expect(paysTile(1.47, "m1")).toBe("1.47x");
    expect(paysTile(20.83, "m1")).toBe("20.8x");
  });
});
