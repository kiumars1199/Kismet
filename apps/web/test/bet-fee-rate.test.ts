// A Polymarket bet's own fee rate, read back from the fee the scan worked out (Dec 29): the same topic holds markets at 1% and at 5%.
import { describe, expect, it } from "vitest";
import { betFeeRate, feeRate } from "@/lib/execution";
import { sideAt } from "@/lib/reprice";
import type { Side } from "@/lib/types";

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const at = (ask: number, rate: number) => ({ ask, fee: r4(rate * ask * (1 - ask)) });

describe("betFeeRate", () => {
  it("is the market's own rate", () => {
    expect(betFeeRate(at(0.5, 0.01), "politics")).toBeCloseTo(0.01, 3);
    expect(betFeeRate(at(0.4, 0.05), "crypto")).toBeCloseTo(0.05, 3);
    expect(betFeeRate({ ask: 0.5, fee: 0 }, "sports")).toBe(0);
  });
  it("is exactly the topic's rate when the rounded fee fits it, at any price", () => {
    for (const cat of ["sports", "crypto", "politics", "geopolitics"]) for (let c = 1; c < 100; c++) expect(betFeeRate(at(c / 100, feeRate(cat)), cat)).toBe(feeRate(cat));
  });
  it("is the topic's rate without a usable price or fee", () => {
    expect(betFeeRate({ ask: 0, fee: 0 }, "sports")).toBe(0.05);
    expect(betFeeRate({ ask: 0.5, fee: NaN }, "sports")).toBe(0.05);
  });
  it("a live price keeps the bet's own fee", () => {
    const s = { side_index: 0, outcome: "Yes", ...at(0.5, 0.01), mid: 0.49, win_prob: 0.5, win_prob_low: 0.4, edge: 0, edge_low: 0, roi_pct: 0 } as unknown as Side;
    expect(sideAt(s, { ask: 0.6, bid: 0.58 }, { category: "politics" } as Parameters<typeof sideAt>[2]).fee).toBeCloseTo(0.0024, 4);
  });
});
