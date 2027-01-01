// Jan 1 2027: a Fed bet with one seller at 40%, no buyer and a last sale at 4% read "40% chance (Kalshi price)" on its page.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { kalshiBetMarket } from "@/lib/data/kalshi-home";
import { HONEST_MAX_SPREAD } from "@/lib/data/honest";
import { WIDE_GAP, kalshiGapLine } from "@/lib/kalshiChance";
import { KalshiDetail } from "@/components/market/KalshiDetail";
import type { KalshiIndexFile } from "@/lib/types";

const SCAN = 1795111601;
const bet = (bid: number | null, ask: number | null) =>
  kalshiBetMarket(["KXFED-27DEC-T5.50", "Fed funds rate after Dec 2027 meeting?", "Above 5.50%", "finance.fed", "KXFED", bid, ask, 4, 28494, SCAN + 86_400] as KalshiIndexFile["rows"][number], new Map(), SCAN)!;
const line = (bid: number | null, ask: number | null, side: 0 | 1 = 0) => { const m = bet(bid, ask); return kalshiGapLine(m, m.sides[side]!); };
const page = (m: ReturnType<typeof bet>, openS?: number) => renderToStaticMarkup(createElement(KalshiDetail, { m, sideIndex: 0, nowS: SCAN, openS }));

describe("a Kalshi price only sellers stand behind", () => {
  it("nobody buying: says so, with the sellers' price", () => {
    expect(line(null, 40)).toBe("Nobody is offering to buy this right now. 40% is only what sellers ask, so the real chance may be much lower.");
  });
  it("buyers far below the sellers: both prices, on either side of the bet", () => {
    expect(line(11, 83)).toBe("Buyers offer 11% and sellers ask 83%, so the real chance is likely somewhere in between.");
    expect(line(11, 83, 1)).toBe("Buyers offer 17% and sellers ask 89%, so the real chance is likely somewhere in between.");
  });
  it("an ordinary price, a cheap long shot nobody buys and a side with no price have no line", () => {
    expect(line(82, 84)).toBeNull();
    expect(line(20, 30)).toBeNull();   // exactly 10 points: Today still lists it
    expect(line(null, 1)).toBeNull();
    expect(line(null, 40, 1)).toBeNull();
    expect(WIDE_GAP).toBe(HONEST_MAX_SPREAD);
  });
  it("the page then doesn't call the price a chance, and still has its button", () => {
    const html = page(bet(null, 40));
    expect(html).toContain('data-testid="kalshi-gap"');
    expect(html).not.toContain("chance (Kalshi price)");
    expect(html).toContain("Chance: not shown.");
    expect(html).toContain("venue-button");
    expect(page(bet(38, 40))).toContain("chance (Kalshi price)");
    expect(page(bet(38, 40))).not.toContain("kalshi-gap");
    expect(page(bet(null, 40), -1)).not.toContain("kalshi-gap");   // closed
  });
  it("a sportsbook chance has its own line, so no gap line", () => {
    const m = bet(null, 40);
    expect(kalshiGapLine(m, { ...m.sides[0]!, fair: { prob: 0.1, source: "sharp", books: 2, at: SCAN } })).toBeNull();
  });
});
