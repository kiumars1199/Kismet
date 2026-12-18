// T-cov2: the search box's team/player/city rows (/api/suggest). "best N%" is the best return among that entity's
// Best bets (lib/data/edge.ts), never a lower-confidence or no-edge row's, so search doesn't advertise a return the
// Best bets list doesn't show. No Best bet: best_roi is null and the row shows only the open count.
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
