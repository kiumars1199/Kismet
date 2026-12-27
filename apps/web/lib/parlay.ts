// The Parlay page's plain numbers (T-parlay): one place for the totals line and the "why not" line, pure so they are tested.
// The math is lib/combos.ts combo() on the picked legs (cautious chance, payout = 1 / Π(ask + fee)): the same legs give the same
// chance and payout on /check/combo (lib/check/combo.ts uses the same price rule and the same cautious chance).
import { chancePct } from "@/lib/chance";
import { combo, MIN_LEGS, type Leg } from "@/lib/combos";
import { kalshiMultText, multX } from "@/lib/mult";
import { numberText } from "@/lib/intl";

export const PARLAY_STAKE = 10;
/** A multiplier, two decimals, never cents: 4.12x. */
export const parlayX = (x: number): string => `${(Math.round(x * 100) / 100).toFixed(2)}x`;
/** One leg's own payout after its fee, as that bet's own card prints it: a Kalshi bet two decimals (its card, lib/kalshiHome.ts
 *  kalshiPaysText), any other bet the card's multX ("12.3x"). The tray, the Parlay page and its details all use this (audit, Dec 12:
 *  the tray printed "1.4x" for a leg whose card and Parlay page said "1.37x"). */
export const legPaysText = (l: Pick<Leg, "ask" | "fee" | "kalshi_ticker" | "market_id">): string => {
  const cost = l.ask + l.fee;
  if (!(cost > 0)) return "—";
  return l.kalshi_ticker || l.market_id.startsWith("kalshi:") ? kalshiMultText(1 / cost) : multX(1 / cost);
};
/** What `stake` dollars pays if every leg wins: "$41.20". */
export const parlayStakePays = (pays: number, stake = PARLAY_STAKE): string =>
  `$${numberText(Math.round(stake * pays * 100) / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface ParlayTotals { chance: string; pays: string; stake: string; sameEvent: string[] }
/** null with fewer than 2 legs: there is no parlay yet. */
export function parlayTotals(legs: Pick<Leg, "ask" | "fee" | "q" | "q_low" | "event_id" | "event">[]): ParlayTotals | null {
  if (legs.length < MIN_LEGS) return null;
  const c = combo(legs);
  return { chance: chancePct(c.q_low), pays: parlayX(c.pays), stake: parlayStakePays(c.pays), sameEvent: c.same_event };
}

/** The day and teams in a Kalshi event's ticker ("KXNBAGAME-26DEC08SACDEN" and "KXNBATOTAL-26DEC08SACDEN"): for a saved bet whose game key the page no longer has. */
const kalshiCode = (event_id: string): string | null => (event_id.startsWith("kalshi:") && event_id.includes("-") ? event_id.slice(event_id.indexOf("-") + 1) : null);

/** Two sites can't settle one parlay: why this bet can't join the ones picked, null when it can. */
export function otherSiteReason(kalshi: boolean, picked: Pick<Leg, "market_id" | "kalshi_ticker">[]): string | null {
  const on = picked.map((l) => l.market_id.startsWith("kalshi:") || !!l.kalshi_ticker);
  return on.length && on.every((k) => k !== kalshi) ? `The bets in your parlay are on ${kalshi ? "Polymarket" : "Kalshi"}. A parlay has to be on one site.` : null;
}

/** Why a bet can't join: it is from a game the parlay already has (one bet per game). null when it can. `game` is the game key of each bet. */
export function sameGameReason(candidate: { market_id: string; event_id: string; game?: string }, picked: { market_id: string; event_id: string; game?: string }[]): string | null {
  const clash = picked.some((l) => l.market_id !== candidate.market_id && (l.event_id === candidate.event_id || (!!candidate.game && l.game === candidate.game)
    || ((!candidate.game || !l.game) && !!kalshiCode(candidate.event_id) && kalshiCode(candidate.event_id) === kalshiCode(l.event_id))));
  return clash ? "You already have a bet from this game. Pick one bet per game." : null;
}
