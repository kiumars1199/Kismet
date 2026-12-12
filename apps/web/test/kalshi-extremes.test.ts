import { describe, expect, it } from "vitest";
import { kalshiPaysText, kalshiPct, kalshiStakePays } from "@/lib/kalshiHome";

describe("Kalshi numbers at the extremes (audit, Dec 12)", () => {
  it("a price between 0 and 1 never prints as 0% or 100%", () => {
    expect(kalshiPct(0.99999)).toBe(">99.9%");
    expect(kalshiPct(0.00001)).toBe("<0.1%");
    expect(kalshiPct(0.995)).toBe("99.5%");
    expect(kalshiPct(0.52)).toBe("52%");
    expect(kalshiPct(0.525)).toBe("52.5%");
  });
  it("a payout above 1 never prints as 1.00x", () => {
    expect(kalshiPaysText(0.995)).toBe("1.004x");
    expect(kalshiStakePays(0.995, 10)).toBe("$10.05");
    expect(kalshiPaysText(0.66)).toBe("1.48x");
    expect(kalshiPaysText(0.91)).toBe("1.09x");
  });
});
