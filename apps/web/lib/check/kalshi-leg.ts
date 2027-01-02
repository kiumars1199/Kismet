// The parlay checker for Kalshi bets (Dec 24): it only knew Polymarket's, so a Kalshi parlay could not be checked. Server only. The bet is the one its
// own page shows (lib/data/kalshi-detail.ts: Kalshi's live price, Free on the delayed view). Its chance is Kalshi's price, or the sportsbooks'
// where one is matched: nothing of ours stands behind it, so it has no sample (n: null) and a parlay with one gets no score (lib/check/combo.ts).
import { clientKey, rateLimit } from "@/lib/abuse";
import type { Me } from "@/lib/auth/server";
import { gameStarted, kalshiDetail } from "@/lib/data/kalshi-detail";
import { kalshiHomeOn } from "@/lib/data/kalshi-home";
import { freeView } from "@/lib/data/gate";
import { kalshiGameKey } from "@/lib/data/parlayBets";
import type { Store } from "@/lib/data/store";
import { can, type Tier } from "@/lib/entitlements";
import { nowFor } from "@/lib/filters/apply";
import { kalshiGapLine } from "@/lib/kalshiChance";
import { kalshiTitle } from "@/lib/kalshiHome";
import type { Market } from "@/lib/types";
import { baseOf, type CheckBase } from "./compute";
import { isOpenIn } from "./open";
import type { LegLookup } from "./response";

/** The open Kalshi bet `id`, or null: not found, closed, its game started, or this visitor has no Kalshi bets. */
export async function kalshiLegMarket(req: Request, store: Store, tier: Tier, me: Me, id: string): Promise<Market | null> {
  if (!(await kalshiHomeOn(me))) return null;
  const m = await kalshiDetail(can(tier, "exact_edge") ? store : freeView(store), id, async () => !(await rateLimit("book", clientKey(req, me.user?.id))));
  return m && !gameStarted(m, nowFor(store)) && isOpenIn(m, store) ? m : null;
}

export interface KalshiLeg { lookup: LegLookup; base: CheckBase; basis: string }

/** null: nobody sells that side on Kalshi right now, so there is no price to check. */
export function kalshiLegOf(m: Market, side: 0 | 1): KalshiLeg | null {
  const s = m.sides[side];
  if (!s?.xvenue) return null;
  const base = baseOf(m, s), gap = kalshiGapLine(m, s);
  return {
    // one game is many Kalshi events (winner, spread, total): the game is what two bets share
    lookup: { market: { id: m.id, question: kalshiTitle(m.question, s.outcome), event: m.question, event_id: kalshiGameKey(m) }, side, outcome: s.outcome, price: s.ask, venue: base.venue },
    base: { ...base, n: null, ...(gap ? { gap } : {}) },
    basis: s.fair ? "from the sportsbooks' odds" : "Kalshi's own price",
  };
}
