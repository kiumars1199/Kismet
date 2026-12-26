// Check a bet opened as a blank box (Dec 24): nothing to tap, and a first-time visitor had to think of a team. Up to three sports that have
// open bets right now, as one-tap searches. Each is tried with the same search the box runs, so a chip never ends in "No open bets match".
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { TAXONOMY, topicsOf } from "@/lib/taxonomy";
import type { Market } from "@/lib/types";
import type { Store } from "@/lib/data/store";

export const MAX_EXAMPLES = 3;

/** Sports by how many open bets they have, most first: the words a chip would search. Leagues only ("sports.nfl"), not "Sports" itself. */
export function sportsByOpenBets(markets: readonly Market[]): string[] {
  const count = new Map<string, number>();
  for (const m of markets) for (const id of topicsOf(m)) if (/^sports\.[^.]+$/.test(id)) count.set(id, (count.get(id) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => TAXONOMY[id]?.label).filter((l): l is string => !!l && l.length <= 18);
}

const finds = (s: Store, q: string) => apply(s, FilterState.parse({ q, view: "markets", group_by_event: false, page_size: 1 }), undefined, undefined, { quick: true }).rows.length > 0;

/** Up to three words, each of which the checker's search answers with at least one bet. `ks`: the Kalshi list, when the visitor gets it. */
export function exampleWords(store: Store, ks?: Store): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of [...(ks ? sportsByOpenBets(ks.markets) : []), ...sportsByOpenBets(store.markets)]) {
    if (seen.has(w)) continue;
    seen.add(w);
    if ((ks && finds(ks, w)) || finds(store, w)) out.push(w);
    if (out.length === MAX_EXAMPLES || seen.size >= 8) break;   // at most 8 tries: a quiet day shows fewer chips, or none
  }
  return out;
}
