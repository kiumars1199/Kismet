// UI v2 A-Detail: the sentence under the bar reads naturally ("an 85%"), and the highest price where the edge holds uses the venue's fee.
import { describe, expect, it } from "vitest";
import { aPct, gapSentence, maxPrice } from "@/components/market/IceDetail";

describe("A-Detail words and numbers", () => {
  it("a / an before a percentage", () => {
    expect(aPct("70%")).toBe("a 70%");
    for (const p of ["8%", "11%", "18%", "80%", "85%", "89%"]) expect(aPct(p)).toBe(`an ${p}`);
    for (const p of ["1%", "9%", "81%".replace("81", "90"), "100%"]) expect(aPct(p).startsWith("a ")).toBe(true);
  });
  it("the sentence uses it", () => {
    expect(gapSentence({ win_prob: 0.9, edge: 0.03, ranges: undefined }, 0.85)).toBe("The price treats this as an 85% shot. We give it 90%. That gap is your edge.");
  });
  it("max price = our chance minus the venue's own fee, rounded down", () => {
    expect(maxPrice({ win_prob: 0.8 }, 0.012)).toBe(0.78);   // 0.788 → 78%
    expect(maxPrice({ win_prob: 0.8 }, null)).toBe(0.8);
  });
});
