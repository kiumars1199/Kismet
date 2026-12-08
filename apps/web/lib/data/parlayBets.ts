// The bets the Parlay page lists (T-parlay): today's open game bets, one per game (the likeliest side), Kalshi first, then by chance.
// Same source as the honest combos (honestLegs: open, not started, sane spread, closes within a day), so a leg here is a leg there.
// Each carries what the page needs and nothing else; the browser never gets the market file.
import { nowFor } from "@/lib/filters/apply";
import { plainTitle } from "@/lib/card";
import { sportLabel } from "@/lib/ice-home";
import { kalshiTitle } from "@/lib/kalshiHome";
import type { Leg } from "@/lib/combos";
import type { Store } from "./store";
import { honestLegs } from "./honestCombos";

/** `title`: the bet in plain words, from the full market here (its sport decides "goals" or "points"; a saved leg alone cannot tell). */
export interface ParlayBet { leg: Leg; title: string; game: string; sport: string; closes_at: number; kalshi: boolean }
export const PARLAY_LIST_MAX = 30;

const isKalshi = (l: Pick<Leg, "market_id" | "kalshi_ticker">) => l.market_id.startsWith("kalshi:") || !!l.kalshi_ticker;

export function parlayBets(store: Store, max = PARLAY_LIST_MAX): ParlayBet[] {
  const best = new Map<string, ParlayBet>();
  for (const l of honestLegs(store.markets, nowFor(store))) {
    if (!Number.isFinite(l.q_low) || !Number.isFinite(l.q) || !(l.closes_at && l.closes_at > 0)) continue;   // the combo checker needs the cautious chance too
    const m = store.byId.get(l.market_id);
    const { p: _p, basis: _b, game, gid: _g, ...leg } = l;
    const cur = best.get(game);
    if (!cur || l.q_low > cur.leg.q_low) best.set(game, { leg, title: isKalshi(l) || !m ? kalshiTitle(l.question, l.outcome) : plainTitle(m, { outcome: l.outcome, side_index: l.side_index } as never), game, sport: m ? sportLabel(m) : "Sports", closes_at: l.closes_at, kalshi: isKalshi(l) });
  }
  return [...best.values()]
    .sort((a, b) => Number(b.kalshi) - Number(a.kalshi) || b.leg.q_low - a.leg.q_low)
    .slice(0, max);
}
