// The Parlay page's plain numbers (T-parlay): one place for the totals line and the "why not" line, pure so they are tested.
// The math is lib/combos.ts combo() on the picked legs (cautious chance, payout = 1 / Π(ask + fee)): the same legs give the same
// chance and payout on /check/combo (lib/check/combo.ts uses the same price rule and the same cautious chance).
import { chancePct } from "@/lib/chance";
import { combo, MIN_LEGS, type Leg } from "@/lib/combos";

export const PARLAY_STAKE = 10;
/** A multiplier, two decimals, never cents: 4.12x. */
export const parlayX = (x: number): string => `${(Math.round(x * 100) / 100).toFixed(2)}x`;
/** What `stake` dollars pays if every leg wins: "$41.20". */
export const parlayStakePays = (pays: number, stake = PARLAY_STAKE): string =>
  `$${(Math.round(stake * pays * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface ParlayTotals { chance: string; pays: string; stake: string; sameEvent: string[] }
/** null with fewer than 2 legs: there is no parlay yet. */
export function parlayTotals(legs: Pick<Leg, "ask" | "fee" | "q" | "q_low" | "event_id" | "event">[]): ParlayTotals | null {
  if (legs.length < MIN_LEGS) return null;
  const c = combo(legs);
  return { chance: chancePct(c.q_low), pays: parlayX(c.pays), stake: parlayStakePays(c.pays), sameEvent: c.same_event };
}

/** Why a bet can't join: it is from a game the parlay already has (one bet per game). null when it can. `game` is the game key of each bet. */
export function sameGameReason(candidate: { market_id: string; event_id: string; game?: string }, picked: { market_id: string; event_id: string; game?: string }[]): string | null {
  const clash = picked.some((l) => l.market_id !== candidate.market_id && (l.event_id === candidate.event_id || (!!candidate.game && l.game === candidate.game)));
  return clash ? "You already have a bet from this game. Pick one bet per game." : null;
}
