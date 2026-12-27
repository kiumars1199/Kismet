// Dec 27: "Part of the game" on Today's filters. Kalshi's quarter and half winners counted as the full game, and head-to-head bets as the 2nd half.
import { expect, it } from "vitest";
import { derive } from "@/lib/data/derive";
import { kalshiBetTypes } from "@/lib/kalshiGame";
import type { Market } from "@/lib/types";

const bet = (series: string, category = "sports") => ({ kalshi_ticker: `${series}-26DEC27COLHOU-HOU`, question: "Colts at Texans", category, tags: [] }) as unknown as Market;
const part = (series: string, category?: string) => derive(bet(series, category)).period;

it("a half or a quarter is told from the series, wherever it stands", () => {
  for (const [s, want] of [["KXNFL1Q", "1Q"], ["KXNBA4Q", "4Q"], ["KXNBA1H", "1H"], ["KXEPL2H", "2H"], ["KXNCAAF1QTOTAL", "1Q"], ["KXNBA1HSPREAD", "1H"], ["KXLIGUE12HTOTAL", "2H"], ["KXLIGUE11H", "1H"]])
    expect(part(s!), s).toBe(want);
});
it("head to head, qualifiers and other words are not a part of the game", () => {
  for (const s of ["KXNFLGAME", "KXNBAH2HPTS", "KXPGAH2H", "KXF1H2H", "KXF1QUALIFY", "KXNCAAFB12QUAL", "KX1HOMEGAME"]) expect(part(s), s).toBe("full");
  expect(part("KXEFTA2HOUSE", "politics")).toBe("full");
});
it("who wins a half or a quarter is a moneyline; a head to head is not", () => {
  expect(kalshiBetTypes(bet("KXNFL1Q"))).toContain("moneyline");
  expect(kalshiBetTypes(bet("KXNBAH2H"))).not.toContain("moneyline");
});
