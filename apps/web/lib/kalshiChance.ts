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

/** Under a parlay's numbers, for its bets whose price only sellers stand behind (`gap`: the line above). Their price is multiplied in as if it were their
 *  chance: "Chance all win 23%" had a Fed bet nobody was buying in it as 40%, without a word (Jan 1). null: none. */
export function parlayGapLine(legs: { title: string; gap?: string | null }[]): string | null {
  const wide = legs.filter((l) => l.gap);
  if (!wide.length) return null;
  return `${wide.map((l) => `“${l.title}”: ${l.gap}`).join(" ")} That makes the parlay's real chance lower too.`;
}

/** How far apart buyers and sellers can be before the sellers' price stops being a chance: the same 10 points Today leaves bets out at
 *  (HONEST_MAX_SPREAD in lib/data/honest.ts, which the browser does not load). */
export const WIDE_GAP = 0.1;
/** The line for a price only sellers stand behind, or null. Buying the other side costs 1 less what buyers offer for this one, so the two prices give the
 *  gap. Jan 1: a Fed bet with one seller at 40%, no buyer and a last sale at 4% read "40% chance". A sportsbook chance has its own line and needs none. */
export function kalshiGapLine(m: Pick<Market, "sides">, s: Side): string | null {
  if (s.fair || kalshiPays(s.ask) === null) return null;
  const other = m.sides.find((x) => x.side_index !== s.side_index);
  const buyers = other?.xvenue ? Math.max(0, 1 - other.ask) : 0;
  if (!(s.ask - buyers > WIDE_GAP + 1e-9)) return null;
  return buyers > 0
    ? `Buyers offer ${kalshiPct(buyers)} and sellers ask ${kalshiPct(s.ask)}, so the real chance is likely somewhere in between.`
    : `Nobody is offering to buy this right now. ${kalshiPct(s.ask)} is only what sellers ask, so the real chance may be much lower.`;
}
