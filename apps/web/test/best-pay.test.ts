// M3: the best payout across venues and the "Pays more on X" line (lib/betFigures.ts bestPay, lib/ice-home.ts rowFigures, the honest list's side pick).
import { describe, expect, it } from "vitest";
import { bestPay } from "@/lib/betFigures";
import { honestSide } from "@/lib/data/honest";
import { rowFigures } from "@/lib/ice-home";
import type { Market, Side, SideXvenue, StoreMarket } from "@/lib/types";

const side = (o: Partial<Side> = {}): Side => ({ side_index: 0, outcome: "Cavaliers", ask: 0.52, mid: 0.52, fee: 0.0125, win_prob: 0.6, win_prob_low: 0.5, edge: 0.07, edge_low: 0.02, roi_pct: 12, model_level: "niche", model_neff: 120, model_events: 40, ...o });
const kalshi = (ask: number, fee: number, o: Partial<SideXvenue> = {}): SideXvenue => ({ venue: "kalshi", ticker: "KXNBAGAME-X-CLE", ask, fee, mult: 1 / (ask + fee), url: "https://kalshi.com/markets/kxnbagame", at: 1_800_000_000, ...o });
const m = { us: undefined, best: { side_index: 0 } } as unknown as Market;

describe("bestPay", () => {
  it("a bet listed on one venue pays that venue's payout and says nothing about venues", () => {
    const b = bestPay(m, side());
    expect(b.paysText).toBe("1.88x");           // 1 / (0.52 + 0.0125)
    expect(b.line).toBeNull();
    expect(b.best).toBeNull();
    expect(b.venues.map((v) => v.venue)).toEqual(["polymarket"]);
  });
  it("Kalshi pays more: that payout is the one shown, and the line names it", () => {
    const b = bestPay(m, side({ xvenue: kalshi(0.5, 0.0175) }));   // 1 / 0.5175 = 1.93x
    expect(b.paysText).toBe("1.93x");
    expect(b.best?.venue).toBe("kalshi");
    expect(b.line).toBe("Pays more on Kalshi: 1.93x vs 1.88x");
    expect(b.venues.map((v) => v.venue)).toEqual(["polymarket", "kalshi"]);
    expect(b.pays).toBeCloseTo(1 / 0.5175, 6);
  });
  it("Polymarket pays more: it stays the payout, and the line says so", () => {
    const b = bestPay(m, side({ xvenue: kalshi(0.56, 0.0172) }));   // 1 / 0.5772 = 1.73x
    expect(b.paysText).toBe("1.88x");
    expect(b.best?.venue).toBe("polymarket");
    expect(b.line).toBe("Pays more on Polymarket: 1.88x vs 1.73x");
  });
  it("on a Polymarket US card the US price and fee are the card's venue", () => {
    const us = { us: { ask: 0.5, fee: 0.0125, url: "https://polymarket.us/x", roi_pct: 10, edge: 0.05 }, best: { side_index: 0 } } as unknown as Market;
    const b = bestPay(us, side({ xvenue: kalshi(0.6, 0.017) }));   // US 1 / 0.5125 = 1.95x, Kalshi 1 / 0.617 = 1.62x
    expect(b.line).toBe("Pays more on Polymarket US: 1.95x vs 1.62x");
  });
  it("two venues that print the same payout are a tie, never 'more'", () => {
    const b = bestPay(m, side({ ask: 0.5195, fee: 0.0129, xvenue: kalshi(0.5195, 0.0129) }));   // 1 / 0.5324 = 1.88x on both
    expect(b.line).toBe("Pays the same on both: 1.88x");
    expect(b.best).toBeNull();
    expect(b.venues).toHaveLength(2);
  });
  it("a Kalshi price outside (0, 1) or with no usable fee is ignored", () => {
    for (const x of [kalshi(1.2, 0.01), kalshi(0, 0), kalshi(Number.NaN, 0.01)]) {
      const b = bestPay(m, side({ xvenue: x }));
      expect(b.line).toBeNull();
      expect(b.venues).toHaveLength(1);
    }
  });
  it("payouts are multipliers, never cents or dollars", () => {
    const b = bestPay(m, side({ xvenue: kalshi(0.5, 0.0175) }));
    expect(`${b.line}${b.paysText}`).not.toMatch(/¢|\$/);
  });
});

describe("rows and the honest list use the best payout", () => {
  it("rowFigures prints the better payout and the line; the price stays the card's venue price", () => {
    const f = rowFigures(m, side({ xvenue: kalshi(0.5, 0.0175) }));
    expect(f.pays).toBe("1.93x");
    expect(f.price).toBe("52%");
    expect(f.venueLine).toBe("Pays more on Kalshi: 1.93x vs 1.88x");
  });
  it("an unmatched row has no venue line", () => {
    expect(rowFigures(m, side()).venueLine).toBeNull();
  });
  it("a payout range is judged on the best payout: 1.48x on Polymarket and 1.55x on Kalshi sits in 1.5–3x", () => {
    const a = side({ ask: 0.66, fee: 0.0156, win_prob: 0.7 });                                        // 1 / 0.6756 = 1.48x
    const b = side({ side_index: 1, outcome: "Pacers", ask: 0.34, fee: 0.0156, win_prob: 0.3 });     // 1 / 0.3556 = 2.81x
    const none = { ...m, sides: [a, b] } as unknown as StoreMarket;
    expect(honestSide(none, { min: 1.5, max: 3 })?.outcome).toBe("Pacers");                          // only Pacers is in range on Polymarket alone
    const both = { ...m, sides: [{ ...a, xvenue: kalshi(0.63, 0.0163) }, b] } as unknown as StoreMarket;   // Cavaliers on Kalshi: 1 / 0.6463 = 1.55x
    expect(honestSide(both, { min: 1.5, max: 3 })?.outcome).toBe("Cavaliers");                       // now in range, and the likelier of the two
  });
});
