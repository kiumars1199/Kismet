// K1: the chance line of a Kalshi row, in its own module so neither lib/ice-home.ts (loaded by every bet card) nor lib/kalshiHome.ts
// pulls in the other: the landing's first-load JS stays inside its budget.
import { chanceLine } from "@/lib/chance-line";
import { kalshiAgeNote, kalshiFeeLine, kalshiPays, kalshiPaysText, kalshiPct } from "@/lib/kalshiHome";
import type { Market, Side } from "@/lib/types";

/** The one chance line on a Kalshi row: "Sharp sportsbooks: 64%" when the bet is matched to a Polymarket side that has a sharp-sportsbook
 *  fair chance, else "Kalshi price: 52%" (Kalshi's own buy price for this side, exactly). */
export function kalshiChanceLine(m: Pick<Market, "us" | "best">, s: Side): string {
  return s.fair && Number.isFinite(s.fair.prob) ? chanceLine(m, s) : `Kalshi price: ${kalshiPct(s.ask)}`;
}

/** K2: the numbers on a Kalshi bet's detail page for one side, all from the side as it stands (the live ask when the quote was read,
 *  else the crawled one with its age). Price and payout come from the ask exactly, like the row. */
export interface KalshiDetailFigures { price: string; pays: string; chance: string; fee: string | null; age: string | null; sharp: boolean; priced: boolean }
export function kalshiDetailFigures(m: Pick<Market, "us" | "best" | "fee_mult">, s: Side, nowS: number): KalshiDetailFigures {
  // No one is selling this side on Kalshi (the side carries no usable ask): no "0.00x" / "100%", no chance line built from it, no button
  if (kalshiPays(s.ask) === null) return { price: "—", pays: "—", chance: "No price on Kalshi for this side right now.", fee: null, age: null, sharp: false, priced: false };
  return {
    priced: true,
    price: kalshiPct(s.ask), pays: kalshiPaysText(s.ask, m.fee_mult), chance: kalshiChanceLine(m, s), fee: kalshiFeeLine(s),
    age: kalshiAgeNote(s, nowS), sharp: !!(s.fair && Number.isFinite(s.fair.prob)),
  };
}
