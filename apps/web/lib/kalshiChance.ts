// K1: the chance line of a Kalshi row, in its own module so neither lib/ice-home.ts (loaded by every bet card) nor lib/kalshiHome.ts
// pulls in the other: the landing's first-load JS stays inside its budget.
import { chanceLine } from "@/lib/ice-home";
import { kalshiPct } from "@/lib/kalshiHome";
import type { Market, Side } from "@/lib/types";

/** The one chance line on a Kalshi row: "Sharp sportsbooks: 64%" when the bet is matched to a Polymarket side that has a sharp-sportsbook
 *  fair chance, else "Kalshi price: 52%" (Kalshi's own buy price for this side, exactly). */
export function kalshiChanceLine(m: Pick<Market, "us" | "best">, s: Side): string {
  return s.fair && Number.isFinite(s.fair.prob) ? chanceLine(m, s) : `Kalshi price: ${kalshiPct(s.ask)}`;
}
