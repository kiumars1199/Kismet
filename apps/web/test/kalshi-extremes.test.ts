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

describe("review, Dec 12", () => {
  it("a sub-cent ask just under 1.5x sits in the tab its printed payout names", async () => {
    const { rangePays } = await import("@/lib/betFigures");
    const { honestSide } = await import("@/lib/data/honest");
    const { kalshiFee } = await import("@/lib/kalshiHome");
    const side = (i: number, ask: number) => ({ side_index: i, ask, fee: kalshiFee(ask) }) as never;
    const m = { us: null, best: { side_index: 0 }, sides: [side(0, 0.651), side(1, 0.36)] } as never;
    expect(rangePays(m, side(0, 0.651))).toBe(1.5);
    expect(kalshiPaysText(0.651)).toBe("1.50x");
    // in the 1.5–3x tab the chooser finds it in range; in the 1.1–1.5x tab it does not
    const inUpper = honestSide(m, { min: 1.5, max: 3 });
    expect((inUpper as unknown as { ask: number }).ask).toBe(0.651);
  });
  it("0.999 never prints 1.000x", () => {
    expect(kalshiPaysText(0.999)).toBe("1.0009x");
  });
});
