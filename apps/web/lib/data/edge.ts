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

type EdgeFields = { tier?: FlagTier; execution?: Pick<Execution, "verdict">; closes_at?: number; us?: { edge?: number | null } | null };

/** Tier best, price check "worth it" or "thin", and (when `now` is given) still open. A row's tier is set by the store
 *  (buildStore: every flag row has one) and by live re-pricing (tiers only drop), so this reads the row as it stands. */
export function hasEdge(m: EdgeFields, now?: number): boolean {
  return m.tier === EDGE_TIER && !!m.execution && VERDICTS.includes(m.execution.verdict) && edgeAtShownPrice(m) && (now === undefined || (m.closes_at ?? 0) > now);
}

/** Gate 2: an edge at the price the user would pay on the venue the bet shows (lib/card cardVenue). A bet listed on Polymarket US is
 *  shown, bought and judged at the US quote, so its own US edge decides (our chance above the US price plus the US fee); a bet that is
 *  not on Polymarket US (us null) or a scan from before the US venue (us undefined) is judged at the international price, which the
 *  engine's tier already did. Free's banded US edge keeps its sign (lib/data/gate.ts usBanded), so Free and paid agree. */
export function edgeAtShownPrice(m: Pick<EdgeFields, "us">): boolean {
  if (m.us == null) return true;
  return typeof m.us.edge === "number" && m.us.edge > 0;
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

/** T-cov3: the ladder is a server-side switch, off unless KISMET_LADDER=1. `ld=1` in a URL only asks for it; apply() honours
 *  the ask only while this is on, so no visitor can turn it on. It stays off until engine/precompute.py counts (counts.json,
 *  top.json) mirror the ladder, or the list and the counts beside it would disagree. */
export const ladderOn = () => process.env.KISMET_LADDER === "1";

/** T-cov3: ladders. An event often lists several bets (rungs of one price ladder, sides of one game); the Best bets
 *  list keeps one per event, the event's top bet by rank (byRank: best return, then the earlier close, then id; the
 *  same whatever the page's sort), and says how many more the event has, so a card can offer "+N more in this event".
 *  The event view (/api/events/[id], eventBody) keeps every one. Input: rows that passed the page's filters, in page
 *  order; output: one row per event in that order, the event's top row standing where the event's first row stood. */
export function ladder<R extends { market: StoreMarket }>(rows: R[]): (R & { moreInEvent: number })[] {
  const top = new Map<string, { row: R; n: number }>();
  for (const r of rows) {
    const t = top.get(r.market.event_id);
    if (!t) top.set(r.market.event_id, { row: r, n: 1 });
    else {
      t.n++;
      if (byRank(r.market, t.row.market) < 0) t.row = r;
    }
  }
  const out: (R & { moreInEvent: number })[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const e = r.market.event_id;
    if (seen.has(e)) continue;
    seen.add(e);
    const t = top.get(e)!;
    out.push({ ...t.row, moreInEvent: t.n - 1 });
  }
  return out;
}
