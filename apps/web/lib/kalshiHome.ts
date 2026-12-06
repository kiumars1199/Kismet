// K1 (owner, Dec 5): Kalshi is Kismet's main platform. With KALSHI_DATA_PERMISSION=true the home "Most likely" list is made of Kalshi
// bets and each one sends the person to Kalshi. The pure, client-safe parts live here (no server code, no zod): what a Kalshi bet's id
// looks like, the wording, the chance line. The server builds the rows (lib/data/kalshi-home.ts). With the switch off none of this is
// used: no Kalshi row exists, no Kalshi word is printed.
import type { Market, Side } from "@/lib/types";
// kalshiChanceLine lives in lib/kalshiChance.ts: this module stays free of the taxonomy code, so the landing's Kalshi row stays light.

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


/** THE Kalshi fee and payout rule (owner, Dec 6, checked against Kalshi's app): Kalshi shows the payout AFTER its taker fee.
 *  Fee per contract = 0.07 x P x (1 - P), unrounded (the general schedule; some series differ). Payout = 1 / (ask + fee):
 *  66c -> 1.48x, 91c -> $10 pays $10.92. Every Kalshi payout Kismet shows (card, detail, sort, ranges, combo legs) comes from here. */
export const kalshiFee = (ask: number): number => 0.07 * ask * (1 - ask);
/** Payout multiplier after the fee, 1 / (ask + fee). null without a usable price (ask in dollars, 0-1 exclusive). */
export function kalshiPays(ask: number | null | undefined): number | null {
  return ask == null || !(ask > 0 && ask < 1) ? null : 1 / (ask + kalshiFee(ask));
}
/** The payout Kalshi shows, after the fee, two decimals ("1.48x"). */
export const kalshiPaysText = (ask: number): string => `${(Math.round((kalshiPays(ask) ?? 0) * 100) / 100).toFixed(2)}x`;
/** What `stake` dollars pays if the bet wins, after the fee, as dollars ("$10.92" for $10 at 91c). */
export function kalshiStakePays(ask: number, stake: number): string {
  return `$${(Math.round(stake * (kalshiPays(ask) ?? 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Details line: Kalshi's fee per contract (the payout shown already includes it). Cents are the owner's wording for this one line. */
export function kalshiFeeLine(s: Pick<Side, "ask" | "xvenue">): string | null {
  const x = s.xvenue;
  if (!x || !(x.fee >= 0)) return null;
  const c = x.fee * 100;
  return `Kalshi fee: ${c < 0.5 ? "under 1" : `about ${Math.round(c)}`}¢ a contract, already in the payout above.`;
}

/** "Kalshi price 12 min old" when the quote on a row is older than 2 minutes (live quotes are seconds old; a crawled price is not). */
export const KALSHI_STALE_S = 120;
export function kalshiAgeNote(s: Pick<Side, "xvenue">, nowS: number): string | null {
  const at = s.xvenue?.at;
  if (at === undefined || nowS - at <= KALSHI_STALE_S) return null;
  const min = Math.floor((nowS - at) / 60);
  return `Kalshi price ${min >= 120 ? `${Math.floor(min / 60)} h` : `${min} min`} old`;
}
