// Server-side tier shaping (docs/08 LIMITS, docs/15 § Paywall): the client never receives what the tier
// doesn't allow. Free = 10 rows (Best bets: the day's sample, lib/data/respond.ts), page 1 only, estimated return / edge / win chance as ranges, price check
// limited to the first share. Pro and Premium get the data untouched.
import type { MarketsResponse } from "@/lib/api";
import { can, type Tier } from "@/lib/entitlements";
import { rowCap } from "@/lib/settings-core";
import type { CheckResult } from "@/lib/execution";
import type { Execution, Side, SideRanges, StoreMarket, UsQuote } from "@/lib/types";
import type { Store } from "./store";

const ROI = [0, 5, 10, 20, 50];           // % bands: <0, 0–5, 5–10, 10–20, 20–50, 50+
const EDGE = [0, 0.02, 0.05, 0.1, 0.2];   // $ per share: <0¢, 0–2¢, 2–5¢, 5–10¢, 10–20¢, 20¢+

/** [lo, hi] band containing x; null = open end. */
export function band(x: number, cuts: number[]): [number | null, number | null] {
  if (!Number.isFinite(x) || x < cuts[0]) return [null, cuts[0]];
  let i = cuts.length - 1;
  while (x < cuts[i]) i--;
  return [cuts[i], cuts[i + 1] ?? null];
}
/** Number to send in place of the exact value: the band's low end (just under 0 for the negative band). */
const low = ([lo, hi]: [number | null, number | null], neg: number) => lo ?? (hi as number) + neg;
const floor5 = (p: number) => Math.floor(p * 20) / 20;
/** A sharp-sportsbook fair chance as Free gets it: a whole percent, 1%..99% (the card prints no more than that). */
export const wholeFairProb = (p: number) => Math.min(0.99, Math.max(0.01, Math.round(p * 100) / 100));

export function rangeSide(s: Side): Side {
  const r: SideRanges = { roi_pct: band(s.roi_pct, ROI), edge: band(s.edge, EDGE) };
  return {
    ...s,
    roi_pct: low(r.roi_pct, -1),
    edge: low(r.edge, -0.01),
    edge_low: low(band(s.edge_low, EDGE), -0.01),
    win_prob: floor5(s.win_prob),
    win_prob_low: floor5(s.win_prob_low),
    // public sportsbook info, not our edge: Free sees it, as a whole percent
    ...(s.fair ? { fair: { ...s.fair, prob: wholeFairProb(s.fair.prob) } } : {}),
    ...(s.realistic_edge != null ? { realistic_edge: low(band(s.realistic_edge, EDGE), -0.01) } : {}),
    ranges: r,
  };
}

/** Free US quote: edge and return as their band's low end; null (listed, no live book) stays null. */
export function usBanded(q: UsQuote): UsQuote {
  return {
    ...q,
    // a positive edge in the 0–2 pts band goes out just above 0, so the one has-an-edge rule (lib/data/edge.ts edgeAtShownPrice,
    // edge > 0) gives Free the same Best bets as paid; the band it rebuilds (lib/betFigures bandOf) is the same 0–2 pts
    edge: q.edge == null ? null : q.edge > 0 && q.edge < EDGE[1]! ? 0.001 : low(band(q.edge, EDGE), -0.01),
    roi_pct: q.roi_pct == null ? null : low(band(q.roi_pct, ROI), -1),
  };
}

/** Free price check: verdict and the first share only (no stake table, capacity or limit price). */
export function freeExecution<X extends CheckResult>(x: X): X {
  if (!("net_edge" in x)) return x;   // no sellers: nothing to hide
  const { capacity_usd: _c, retention: _r, limit_price: _lp, limit_edge: _le, stakes: _s, ...rest } = x as Execution;
  return {
    ...rest,
    net_edge: low(band(x.net_edge, EDGE), -0.01),
    gross_edge: low(band(x.gross_edge, EDGE), -0.01),
    stakes: [],
  } as Execution as X;
}

/** The price a side's card shows (lib/card cardVenue): the Polymarket US quote on the best side of a US-listed market, else the side's own. */
export const shownPrice = (m: Pick<StoreMarket, "us" | "best">, s: Pick<Side, "side_index" | "ask">): number | null =>
  m.us != null && s.side_index === m.best.side_index ? m.us.ask : s.ask;
const wholePct = (p: number) => Math.round(p * 100);

/** Does the side's shown chance read above its shown price (whole percent, as the card prints both)? Free sees its chance in 5-point steps
 *  (docs/15), so a Best bet whose 5-point floor reads at or below its price ("90% / price 90%") stays out of Free's sample (Gate 2). */
export const readsAbovePrice = (m: Pick<StoreMarket, "us" | "best">, s: Side): boolean => {
  const price = shownPrice(m, s);
  return price == null || wholePct(s.win_prob) > wholePct(price);
};

export function gateMarket<M extends StoreMarket>(m: M, tier: Tier): M {
  if (can(tier, "exact_edge")) return m;
  const best = rangeSide(m.best);
  return {
    ...m,
    sides: m.sides.map((s) => (s.side_index === m.best.side_index ? best : rangeSide(s))),
    best,
    ...(m.execution ? { execution: freeExecution(m.execution) } : {}),
    // Polymarket US quote: where to bet and its price stay; the US edge and return are banded like the side's
    // (T-302), so Free's "On Polymarket US" set, count and star rating match Pro's (min_edge is a band cut)
    ...(m.us ? { us: usBanded(m.us) } : {}),
  };
}

const freeViews = new WeakMap<Store, Store>();
/** The store as Free sees it (RT-04): list rows and event lists already banded, so filters, sorts and facet counts
 *  run on the ranges Free is shown and can't be used as an oracle for the exact numbers. byId / flagsById stay
 *  exact for a counted reveal (marketBody with shown = "pro"). Built once per loaded store. */
export function freeView(store: Store): Store {
  let v = freeViews.get(store);
  if (!v) {
    const free = (m: StoreMarket) => gateMarket(m, "free");
    const lists = (map: Map<string, StoreMarket[]>) => new Map([...map].map(([k, list]) => [k, list.map(free)]));
    // The view inherits from the store instead of copying it (audit round 2, Dec 12): a spread ran the store's lazy getters, so the first
    // Free tap after each scan built the whole search index and slug map (about half a store build). Inherited, `search` stays lazy and
    // shared, and later changes to the store (meta) show through. The Free slug and event lists are built on first use, like the store's own.
    let slugs: Map<string, StoreMarket[]> | undefined, events: Map<string, StoreMarket[]> | undefined;
    v = Object.create(store, {
      markets: { value: store.markets.map(free), enumerable: true },
      flags: { value: store.flags.map(free), enumerable: true },
      byEvent: { get: () => (events ??= lists(store.byEvent)), enumerable: true },
      bySlug: { get: () => (slugs ??= lists(store.bySlug)), enumerable: true },
    }) as Store;
    freeViews.set(store, v);
    freeViewSet.add(v);
  }
  return v;
}
const freeViewSet = new WeakSet<Store>();
/** Is `store` a Free view (freeView's answer): what a Free plan sees, never what a paid plan sees. */
export const isFreeView = (store: Store): boolean => freeViewSet.has(store);

/** `max`: rows to keep; default the tier's rows per request (Free: site setting free_rows, default 10). The Free Best
 *  bets sample passes its own size (FREE_BEST_BETS_A_DAY), so the setting can't cut or widen the daily allowance. */
export function gateMarkets(r: MarketsResponse, tier: Tier, max = rowCap(tier)): MarketsResponse {
  if (can(tier, "exact_edge")) return r;
  const rows = r.rows.slice(0, max).map(({ market, side }) => {
    const g = gateMarket(market, tier);
    return { market: g, side: g.sides.find((s) => s.side_index === side.side_index) ?? rangeSide(side) };
  });
  const groups = r.groups
    ?.filter((g) => g.start < rows.length)
    .map((g) => ({ ...g, count: Math.min(g.count, rows.length - g.start) }));
  return { ...r, page: 1, pages: 1, rows, groups };
}
