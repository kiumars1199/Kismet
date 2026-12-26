// Audit fail 7: the side panel shows counts the way the web app does (docs/18 §4), never raw.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatCount, pays, pct } from "../src/format";

describe("formatCount (kept in sync with apps/web/lib/format.ts)", () => {
  it("is exact under 1,000 and rounds down above", () => {
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1313.7)).toBe("1.3K");
    expect(formatCount(9666)).toBe("9.6K");
    expect(formatCount(12_340)).toBe("12.3K");   // T-288: one decimal (was "12K")
    expect(formatCount(16_896)).toBe("16.8K");
    expect(formatCount(1_000)).toBe("1K");
    expect(formatCount(1_333_014)).toBe("1.3M");
    expect(formatCount(null)).toBe("—");
  });

  it("the side panel prints no raw toLocaleString counts", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../src/sidepanel.ts"), "utf8");
    expect(src).not.toMatch(/model_(neff|events)\)?\.toLocaleString|Math\.round\(b\.model_neff\)/);
    expect(src).toMatch(/formatCount\(b\.model_events\)/);
  });
});

// Audit, Dec 12: the side panel's payout and percent read like the web card (apps/web lib/card.ts multX after the fee, lib/chance.ts chancePct)
describe("pays and pct (kept in sync with apps/web lib/card.ts multX and lib/chance.ts chancePct)", () => {
  it("pays is 1 / (price + fee) with the card's decimals", () => {
    expect(pays(0.61, 0.012)).toBe("1.61x");
    expect(pays(0.72, 0.01)).toBe("1.37x");
    expect(pays(0.2)).toBe("5.00x");
    expect(pays(0.08, 0.003)).toBe("12x");
    expect(pays(0.045, 0.003)).toBe("20.8x");
    expect(pays(0.009)).toBe("111x");
    expect(pays(null)).toBe("—");
    expect(pays(1)).toBe("—");
  });
  it("pct never reads 0% or 100% for a price strictly between", () => {
    expect(pct(0.79)).toBe("79%");
    expect(pct(0.001)).toBe("<1%");
    expect(pct(0.997)).toBe(">99%");
    expect(pct(0)).toBe("0%");
  });
});
