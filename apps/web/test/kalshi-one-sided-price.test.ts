// Jan 1, real prices: "S&P 7,500 to 7,524.99" had one seller asking 54 cents, no buyer and a last sale at 1 cent. Today listed it at a 54% chance.
import { expect, it } from "vitest";
import { honestBetOk } from "@/lib/data/honest";
import { kalshiBetMarket } from "@/lib/data/kalshi-home";

const SCAN = 1795111601;
const listed = (bid: number | null, ask: number | null) => {
  const m = kalshiBetMarket(["KXINX-26DEC31H1600-B7512", "S&P price range on Dec 31, 2026 at 4pm EST?", "7,500 to 7,524.9999", "finance.daily-close", "KXINX", bid, ask, 1, 4, SCAN + 86_400], new Map(), SCAN);
  return !!m && honestBetOk({ ...m, derived: {} } as never, SCAN);
};

it("a price with nobody on the other side is not a chance: not listed", () => {
  expect(listed(null, 54)).toBe(false);
  expect(listed(64, null)).toBe(false);
});
it("a long shot nobody buys yet, a sure thing nobody sells, and a normal price still are", () => {
  expect(listed(null, 4)).toBe(true);
  expect(listed(96, null)).toBe(true);
  expect(listed(52, 54)).toBe(true);
  expect(listed(40, 54)).toBe(false);   // as before: 14 points apart
});
