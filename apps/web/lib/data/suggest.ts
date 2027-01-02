// T-cov2: the search box's team/player/city rows (/api/suggest). "best N%" is the best return among that entity's
// Best bets (lib/data/edge.ts), never a lower-confidence or no-edge row's, so search doesn't advertise a return the
// Best bets list doesn't show. No Best bet: best_roi is null and the row shows only the open count.
import { TEXT_ALIASES, TOPIC_ALIASES } from "@/lib/search/aliases";
import { rangeSide } from "@/lib/data/gate";
import type { SideRanges, StoreMarket } from "@/lib/types";
import { hasEdge } from "./edge";

export interface EntityFigures { count: number; best_roi: number | null; ranges?: SideRanges }

export function entityOf(rows: StoreMarket[], exact: boolean, now?: number): EntityFigures {
  const picks = rows.filter((m) => hasEdge(m, now));
  if (!picks.length) return { count: rows.length, best_roi: null };
  const best = picks.reduce((a, m) => (m.best.roi_pct > a.roi_pct ? m.best : a), picks[0]!.best);
  const s = exact ? best : rangeSide(best);
  return { count: rows.length, best_roi: s.roi_pct, ...(s.ranges ? { ranges: s.ranges } : {}) };
}

const TOPIC_WORDS = Object.keys(TOPIC_ALIASES), PHRASES = Object.keys(TEXT_ALIASES).filter((k) => k.includes(" "));
/** The topics the last word typed may be the start of ("we": Weather). Not when it belongs to a name of two words: "super bowl" offered College football,
 *  whose bets go by "bowl games" (Dec 30). */
export function topicsTyped(q: string): string[] {
  const words = q.toLowerCase().split(/\s+/), last = words.at(-1) ?? "", pair = words.slice(-2).join(" ");
  if (last.length < 2 || (words.length > 1 && PHRASES.some((k) => k.startsWith(pair)))) return [];
  return [...new Set(TOPIC_WORDS.filter((k) => k.startsWith(last)).map((k) => TOPIC_ALIASES[k]!))];
}
