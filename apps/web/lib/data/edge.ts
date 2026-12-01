// T-cov2: the one definition of "has an edge". Best bets, All markets cards, Combos, Parlays, Check and Search all read
// it from here, so a bet can't be a pick on one surface and "0 now" on another (the Bitcoin bug: All markets called
// tier-"edge" rows "Better price than usual" while Best bets said Crypto "(0 now)", docs/launch/coverage.md).
// Pure and client-safe: cards call it on rows that never passed through the store (MCP, share, digest).
// No runtime imports: lib/betFigures pulls this into the landing page, so importing lib/filters/state (zod) here put
// ~27 kB gzipped on / and broke the first-load budget (scripts/perf/landing-js.mjs). lib/filters/state reads the
// verdict list from here instead.
import type { Execution, FlagTier, Side, StoreMarket, Verdict } from "@/lib/types";
import type { Store } from "./store";

/** Price-check verdicts that count: Best bets = flags whose price check isn't "not worth it". */
export const EDGE_VERDICTS = ["worth it", "thin"] as const satisfies readonly Verdict[];

/** The engine tier that counts as an edge. The Model lane may change what tier "best" means (engine/scan.py is_best,
 *  or a gate field of its own); this is the one line the web changes with it. Tier "edge" stays visible as "lower
 *  confidence" but is never called an edge. */
export const EDGE_TIER: FlagTier = "best";
const VERDICTS: readonly string[] = EDGE_VERDICTS;

type EdgeFields = { tier?: FlagTier; execution?: Pick<Execution, "verdict">; closes_at?: number };

/** Tier best, price check "worth it" or "thin", and (when `now` is given) still open. A row's tier is set by the store
 *  (buildStore: every flag row has one) and by live re-pricing (tiers only drop), so this reads the row as it stands. */
export function hasEdge(m: EdgeFields, now?: number): boolean {
  return m.tier === EDGE_TIER && !!m.execution && VERDICTS.includes(m.execution.verdict) && (now === undefined || (m.closes_at ?? 0) > now);
}

/** The edge belongs to the market's best side: the other side of a pick is never one. */
export const sideHasEdge = (m: EdgeFields & { best: Pick<Side, "side_index"> }, side: Pick<Side, "side_index">, now?: number): boolean =>
  side.side_index === m.best.side_index && hasEdge(m, now);

/** The row with its `has_edge` field set from the row as it stands (after re-pricing, which may drop its tier). */
export const withEdge = <M extends StoreMarket>(m: M): M => (m.has_edge === hasEdge(m) ? m : { ...m, has_edge: hasEdge(m) });

/** Order of the ranked list: best estimated return first, then the earlier close, then id (stable across reloads). */
export const byRank = (a: StoreMarket, b: StoreMarket): number =>
  b.best.roi_pct - a.best.roi_pct || a.closes_at - b.closes_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const ranked = new WeakMap<Store, StoreMarket[]>();
/** The ranked list: every flag row with an edge, in rank order, built once per loaded store (Free's banded view is its
 *  own Store object, so it gets its own list). Closed rows are dropped by the reader, at its clock. */
export function edgeList(store: Pick<Store, "flags">): StoreMarket[] {
  let v = ranked.get(store as Store);
  if (!v) ranked.set(store as Store, (v = store.flags.filter((m) => hasEdge(m)).sort(byRank)));
  return v;
}
