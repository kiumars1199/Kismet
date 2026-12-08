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


/** The chance on the simple card: the sharp-sportsbook chance when the bet is matched to one ("66%"), else Kalshi's own buy price. */
export function kalshiChancePct(s: Pick<Side, "ask" | "fair">): string {
  return s.fair && Number.isFinite(s.fair.prob) ? `${Math.round(s.fair.prob * 100)}%` : kalshiPct(s.ask);
}

/** The plain title: "Juventus to beat Udinese" when the question is "A vs B" / "A at B" and the side is exactly A or B; else "Question: Outcome" as before
 *  (ties, totals, and sides whose name is not one of the two written in the question, e.g. a city for a team). */
export function kalshiTitle(question: string, outcome: string): string {
  const q = question.replace(/\s+/g, " ").trim(), o = outcome.replace(/\s+/g, " ").trim();
  // A total: "Sacramento at Denver: Total Points" + "Over 225.5 points" -> "Sacramento at Denver: 226 or more points" (the Polymarket card's wording)
  const t = /^(.+?): ?total ([a-z]+)$/i.exec(q), ou = /^(over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?$/i.exec(o);
  if (t && ou) {
    const x = Number(ou[2]), unit = (ou[3] ?? t[2]!).toLowerCase(), half = !Number.isInteger(x);
    const n = ou[1]!.toLowerCase() === "over" ? Math.ceil(x) : Math.floor(x);
    const plain = ou[1]!.toLowerCase() === "over"
      ? (half ? `${n} or more ${unit}` : `more than ${x} ${unit}`)
      : (half ? (n === 0 ? `no ${unit}` : `${n} or fewer ${unit}`) : `fewer than ${x} ${unit}`);
    return `${t[1]}: ${plain}`;
  }
  const m = /^([^:]+?) (?:vs\.?|at) ([^:]+)$/i.exec(q);
  if (m && o) {
    const [a, b] = [m[1]!, m[2]!];
    if (o.toLowerCase() === a.toLowerCase()) return `${a} to beat ${b}`;
    if (o.toLowerCase() === b.toLowerCase()) return `${b} to beat ${a}`;
  }
  return `${q}: ${o}`;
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
