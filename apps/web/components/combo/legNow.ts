// A bet of the Parlay page at its price now: the picked ones (ComboTray) and the ones in the list (app/combos/ParlayBuilder.tsx), by one rule,
// so a bet never shows two payouts on one screen.
import { fetchRow } from "@/lib/api";
import { requoteLeg, type Leg } from "@/lib/combos";

/** Between two looks while someone is there. */
export const LEGS_LOOK_MS = 60_000;
const CHANGES = ["ask", "fee", "q", "q_low", "at", "v", "gap"] as const;
const sellable = (l: Leg) => l.ask > 0 && l.ask < 1 && [l.fee, l.q, l.q_low].every(Number.isFinite);

/** `l` at its price now, or null: nothing changed, it can't be had, nobody sells it right now, or the answer is older than what `l` has. */
export async function legNow(l: Leg): Promise<Leg | null> {
  const m = await fetchRow(l.market_id).catch(() => null), s = m?.sides.find((x) => x.side_index === l.side_index);
  if (!m || !s) return null;
  const next = requoteLeg(l, m, s);
  return sellable(next) && (next.at ?? Infinity) >= (l.at ?? 0) && CHANGES.some((k) => next[k] !== l[k]) ? next : null;
}
