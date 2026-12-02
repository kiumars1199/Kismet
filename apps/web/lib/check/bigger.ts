// "Want a bigger payout?" on /check: a bet from the same ranked Best bets list (lib/data via lib/topBets) that pays more than the one
// checked, preferring the same game, then the same sport, and taking the one with the highest chance to win. Nothing is computed here:
// every number is the list's own. null (the card is hidden) when the list has no such bet.
import type { Store } from "@/lib/data/store";
import { paysOf } from "@/lib/filters/apply";
import { allRows } from "@/lib/topBets";

export interface BiggerPayout { id: string; side_index: 0 | 1; question: string; outcome: string; chance: number; price: number; pays: number }
/** At least this many times the checked bet's payout; a smaller step isn't a different bet. */
export const MIN_STEP = 1.25;

export function biggerPayout(store: Store, marketId: string, side: 0 | 1): BiggerPayout | null {
  const cur = store.byId.get(marketId) ?? store.flagsById.get(marketId);
  const s = cur?.sides.find((x) => x.side_index === side);
  const curPays = s ? paysOf(s) : null;
  if (!cur || curPays === null) return null;
  const rows = allRows(store, { view: "flags", verdicts: ["worth it"] }).filter((r) => {
    const p = paysOf(r.side);
    return r.market.id !== marketId && p !== null && p >= curPays * MIN_STEP && typeof r.side.win_prob === "number" && typeof r.side.ask === "number";
  });
  const rank = (r: (typeof rows)[number]) => (r.market.event_id === cur.event_id ? 2 : r.market.niche === cur.niche ? 1 : 0);
  rows.sort((a, b) => rank(b) - rank(a) || (b.side.win_prob as number) - (a.side.win_prob as number));
  const r = rows[0];
  if (!r) return null;
  return { id: r.market.id, side_index: r.side.side_index as 0 | 1, question: r.market.question, outcome: r.side.outcome, chance: r.side.win_prob as number, price: r.side.ask as number, pays: paysOf(r.side)! };
}
