// K1 (owner, Dec 5): Kalshi is Kismet's main platform. With KALSHI_DATA_PERMISSION=true the home "Most likely" list is made of Kalshi
// bets and each one sends the person to Kalshi. The pure, client-safe parts live here (no server code, no zod): what a Kalshi bet's id
// looks like, the wording, the chance line. The server builds the rows (lib/data/kalshi-home.ts). With the switch off none of this is
// used: no Kalshi row exists, no Kalshi word is printed.
import { chanceLine } from "@/lib/ice-home";
import type { Market, Side } from "@/lib/types";

/** A Kalshi bet row is a Market with this id prefix ("kalshi:KXNFLGAME-26DEC00-X"); Polymarket ids never carry it. */
export const KALSHI_ID_PREFIX = "kalshi:";
export const isKalshiBet = (m: Pick<Market, "id">): boolean => m.id.startsWith(KALSHI_ID_PREFIX);
/** The Kalshi ticker behind a Kalshi bet row. */
export const kalshiTickerOf = (m: Pick<Market, "id">): string => m.id.slice(KALSHI_ID_PREFIX.length);

export const KALSHI_HEADLINE = "Which Kalshi bets are most likely to win?";
export const KALSHI_SENTENCE = "Placing a bet or two? Kismet lists the open Kalshi bets most likely to win at each payout, says where each chance comes from, and shows what $10 pays.";
export const KALSHI_LIST_LINE = "Open Kalshi bets, most likely winners first at each payout. Pick a payout range.";
export const KALSHI_CREDIT_URL = "https://kalshi.com";
/** Server only: does a bare home open on Kalshi bets? Yes unless KALSHI_HOME_DEFAULT=0 (the Kalshi / Polymarket switch is then still there; the e2e run
 *  that exercises the Polymarket home flows sets it, and asks for Kalshi with ven=kalshi). */
export const kalshiHomeDefault = (): boolean => process.env.KALSHI_HOME_DEFAULT !== "0";

/** Kalshi's ask (dollars) as a percent: whole when the ask is whole cents (0.52 -> "52%"), one decimal when Kalshi quotes sub-cent prices
 *  (0.525 -> "52.5%"). It is the ask exactly, never rounded to a neighbour. */
export function kalshiPct(ask: number): string {
  const cents = Math.round(ask * 10_000) / 100;
  return Number.isInteger(cents) ? `${cents}%` : `${cents.toFixed(1)}%`;
}

/** The one chance line on a Kalshi row: "Sharp sportsbooks: 64%" when the bet is matched to a Polymarket side that has a sharp-sportsbook
 *  fair chance, else "Kalshi price: 52%" (Kalshi's own buy price for this side, exactly). */
export function kalshiChanceLine(m: Pick<Market, "us" | "best">, s: Side): string {
  return s.fair && Number.isFinite(s.fair.prob) ? chanceLine(m, s) : `Kalshi price: ${kalshiPct(s.ask)}`;
}

/** The payout Kalshi shows, 1 / ask, two decimals ("1.92x"): no fee in the headline (docs/03 Kalshi bets). From the exact ask. */
export const kalshiPaysText = (ask: number): string => `${(Math.round((1 / ask) * 100) / 100).toFixed(2)}x`;

/** Details lines: Kalshi's fee per contract and the payout after it. Cents are the owner's wording for this one line. */
export function kalshiFeeLine(s: Pick<Side, "ask" | "xvenue">): string | null {
  const x = s.xvenue;
  if (!x || !(x.fee >= 0)) return null;
  const c = x.fee * 100;
  return `Kalshi fee: ${c < 0.5 ? "under 1" : `about ${Math.round(c)}`}¢ a contract. After the fee it pays ${(Math.round(x.mult * 100) / 100).toFixed(2)}x.`;
}

/** "Kalshi price 12 min old" when the quote on a row is older than 2 minutes (live quotes are seconds old; a crawled price is not). */
export const KALSHI_STALE_S = 120;
export function kalshiAgeNote(s: Pick<Side, "xvenue">, nowS: number): string | null {
  const at = s.xvenue?.at;
  if (at === undefined || nowS - at <= KALSHI_STALE_S) return null;
  const min = Math.floor((nowS - at) / 60);
  return `Kalshi price ${min >= 120 ? `${Math.floor(min / 60)} h` : `${min} min`} old`;
}

/** K2: the numbers on a Kalshi bet's detail page for one side, all from the side as it stands (the live ask when the quote was read,
 *  else the crawled one with its age). Price and payout come from the ask exactly, like the row. */
export interface KalshiDetailFigures { price: string; pays: string; chance: string; fee: string | null; age: string | null; sharp: boolean }
export function kalshiDetailFigures(m: Pick<Market, "us" | "best">, s: Side, nowS: number): KalshiDetailFigures {
  return {
    price: kalshiPct(s.ask), pays: kalshiPaysText(s.ask), chance: kalshiChanceLine(m, s), fee: kalshiFeeLine(s),
    age: kalshiAgeNote(s, nowS), sharp: !!(s.fair && Number.isFinite(s.fair.prob)),
  };
}
