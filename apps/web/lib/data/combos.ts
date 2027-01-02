// Suggested combos (docs/18 §5.2): the same for everyone. Tier-"best" bets on different events (by event id) that
// close within a day of the request, never one whose title names a day that is already over (Marc #42/#52); the top 5
// two-leg and three-leg combos by return whose cautious chance Q_low still beats the price.
// A leg count whose combo backtest lost money (or was never tested) is left out.
import { closesWithinDay, combo, legOf, pastDated, type Combo, type ComboPays, type Leg } from "@/lib/combos";
export { COMBO_PAYS, type ComboPays } from "@/lib/combos";
import { band } from "@/lib/data/gate";
import { can, type Tier } from "@/lib/entitlements";
import type { ComboBacktestRecord } from "@/lib/types";
import { nowFor } from "@/lib/filters/apply";
import { edgeList } from "./edge";
import { honestBetOk, honestList } from "./honest";
import { honestCombos, honestLegs } from "./honestCombos";
import { gameKey } from "./parlays";
import type { Store } from "./store";

/** `honest`: built from the honest list (nothing validates), so it carries a chance and a payout and nothing that reads as value (lib/data/honestCombos.ts). */
export interface SuggestedCombo extends Combo { items: Leg[]; ret_range?: [number | null, number | null]; honest?: true }
export interface ComboGroup { size: 2 | 3; record?: ComboBacktestRecord; combos: SuggestedCombo[] }
export interface CombosResponse { groups: ComboGroup[] }

const POOL = 40;   // ponytail: top 40 legs by return → ≤ 9,880 triples; widen if suggestions look samey
const TOP = 5;
const cache = new WeakMap<Store, ComboGroup[]>();
const allCache = new WeakMap<Store, ComboGroup[]>();
const honestCache = new WeakMap<Store, ComboGroup[]>();
const BROWSE_TOP = 20;

function* choose<T>(xs: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) return yield acc;
  for (let i = start; i < xs.length; i++) yield* choose(xs, k, i + 1, [...acc, xs[i]!]);
}

/** Every leg still closes within a day of `now` and names no day that is over. Re-checked per request: the cached
 *  combos live as long as the store, and the clock moves on. */
const legOk = (l: Pick<Leg, "question" | "event">, closesAt: number, now: number) =>
  closesWithinDay(closesAt, now) && !pastDated(`${l.question} ${l.event}`, now, closesAt);
/** The combos whose legs are all still open. Each market is judged once per call (a market sits in many combos). A leg of an honest combo
 *  must also still be a bet (not started, honestBetOk), since the honest list is cached for as long as the store. */
const open = (store: Store, groups: ComboGroup[], now: number) => {
  const memo = new Map<string, { open: boolean; bet: boolean }>();
  const judge = (id: string) => {
    let v = memo.get(id);
    if (!v) {
      const m = store.byId.get(id);
      v = { open: !!m && closesWithinDay(m.closes_at, now) && !pastDated(`${m.question} ${m.event}`, now, m.closes_at), bet: !!m && honestBetOk(m, now) };
      memo.set(id, v);
    }
    return v;
  };
  return groups.map((g) => ({ ...g, combos: g.combos.filter((c) => c.items.every((l) => judge(l.market_id).open && (!c.honest || judge(l.market_id).bet))) })).filter((g) => g.combos.length);
};

/** M4: while nothing validates, the Combos page lists combos of the honest list's real bets (most likely first); once a segment validates,
 *  validated picks only (pickCombos). The Best bets row (suggestCombos) stays picks-only. */
function allCombos(store: Store): ComboGroup[] {
  if (!honestList(store.meta)) return pickCombos(store);
  const hit = honestCache.get(store);
  if (hit) return hit;
  const groups = honestCombos(honestLegs(store.markets, nowFor(store))).map((g) => ({ size: g.size, combos: g.combos as SuggestedCombo[] }));
  honestCache.set(store, groups);
  return groups;
}

/** Every combo with an edge, by leg count (best return first), for leg counts whose combo backtest made money. */
function pickCombos(store: Store): ComboGroup[] {
  const hit = allCache.get(store);
  if (hit) return hit;
  const now = nowFor(store);
  // one leg per game (its best-return side), so every combo is across different games. Keyed by gameKey (parlays.ts), not the event id:
  // Polymarket splits one match across events ("Hungary vs NI" and "Exact Score Hungary vs NI"), and two legs of one match move together.
  // Only validated Best bets are legs (UI v2, owner Dec 2): every consumer (/combos, /api/combos, the suggestions) gets the same rule.
  const perGame = new Map<string, Leg & { roi: number }>();
  for (const m of edgeList(store)) {   // T-cov2: the one ranked list of bets with an edge (lib/data/edge.ts)
    if (!m.validated || !legOk(m, m.closes_at, now)) continue;
    const s = m.best;
    const key = gameKey(m);
    const cur = perGame.get(key);
    if (!cur || s.roi_pct > cur.roi) perGame.set(key, { ...legOf(m, s), roi: s.roi_pct });
  }
  const pool = [...perGame.values()].sort((a, b) => b.roi - a.roi).slice(0, POOL).map(({ roi: _roi, ...l }) => l as Leg);

  const groups: ComboGroup[] = [];
  for (const size of [2, 3] as const) {
    const record = store.backtest.combos?.[String(size)];
    if (!record || !(record.combos > 0) || !((record.roi_pct ?? 0) > 0)) continue;   // lost money in testing → hidden
    const found: SuggestedCombo[] = [];
    for (const items of choose(pool, size)) {
      const c = combo(items);
      if (c.has_edge) found.push({ ...c, items });
    }
    found.sort((a, b) => b.ret - a.ret);
    if (found.length) groups.push({ size, record, combos: found });
  }
  allCache.set(store, groups);
  return groups;
}

export function suggestCombos(store: Store): ComboGroup[] {
  const now = nowFor(store);
  // a leg that closed (or left the day) since the cache was built takes its combos with it; allCombos may have been
  // built for an earlier request, so the check runs on a fresh build too
  let groups = cache.get(store);
  if (!groups) cache.set(store, (groups = pickCombos(store).map((g) => ({ ...g, combos: g.combos.slice(0, TOP) }))));
  return open(store, groups, now);
}

/** Combos page: the top combos per leg count that pay at least `minPays` and less than `maxPays` (same legs and rules as the Best bets row). */
export function browseCombos(store: Store, minPays: ComboPays, maxPays = Infinity): ComboGroup[] {
  return open(store, allCombos(store).map((g) => ({ ...g, combos: g.combos.filter((c) => c.pays >= minPays && c.pays < maxPays) })), nowFor(store))
    .map((g) => ({ ...g, combos: varied(g.combos) }));
}

/** The Combos page in one pass: every tab's list and count from one filtered list of open combos (browseCombos and comboCounts, once per tab, filtered it again each time). */
export function browseAll(store: Store, tabs: readonly { pays: ComboPays; max: number }[]): { lists: Record<number, ComboGroup[]>; counts: number[] } {
  const live = open(store, allCombos(store), nowFor(store));
  const within = (min: number, max: number) => live.map((g) => ({ ...g, combos: g.combos.filter((c) => c.pays >= min && c.pays < max) })).filter((g) => g.combos.length);
  return {
    lists: Object.fromEntries(tabs.map((t) => [t.pays, within(t.pays, t.max).map((g) => ({ ...g, combos: varied(g.combos) }))])),
    counts: tabs.map((t) => within(t.pays, t.max).reduce((n, g) => n + g.combos.length, 0)),
  };
}

/** UI v2 Combos tabs: how many combos each payout bucket [min, max) holds, counted on every combo with an edge (not a capped list). */
export function comboCounts(store: Store, buckets: readonly { min: number; max: number }[]): number[] {
  const all = open(store, allCombos(store), nowFor(store)).flatMap((g) => g.combos);
  return buckets.map((b) => all.filter((c) => c.pays >= b.min && c.pays < b.max).length);
}

/** Best return first, but no leg in more than LEG_REPEAT combos, so one strong leg doesn't fill the page. */
const LEG_REPEAT = 3;
function varied(combos: SuggestedCombo[]): SuggestedCombo[] {
  const used = new Map<string, number>();
  const out: SuggestedCombo[] = [];
  for (const c of combos) {
    if (out.length >= BROWSE_TOP) break;
    if (c.items.some((l) => (used.get(l.market_id) ?? 0) >= LEG_REPEAT)) continue;
    for (const l of c.items) used.set(l.market_id, (used.get(l.market_id) ?? 0) + 1);
    out.push(c);
  }
  return out;
}

/** Free tier: no exact return or win chance (docs/15 § Paywall): return as a band, chances floored to 5%. */
const floor5 = (p: number) => Math.floor(p * 20) / 20;
export function gateCombos(groups: ComboGroup[], tier: Tier): CombosResponse {
  if (can(tier, "exact_edge")) return { groups };
  return {
    groups: groups.map((g) => ({
      ...g,
      combos: g.combos.map((c) => {
        // an honest combo has no return to band; its legs' exact chance (`p`) is floored like `q`, so no field carries it
        const ret_range = c.honest ? undefined : band(c.ret * 100, [0, 5, 10, 20, 50]);
        return {
          ...c, ...(ret_range ? { ret: (ret_range[0] ?? 0) / 100, ret_range } : { ret: 0 }), q: floor5(c.q), q_low: floor5(c.q_low),
          items: c.items.map((l) => ({ ...l, q: floor5(l.q), q_low: floor5(l.q_low), ...(l.p !== undefined ? { p: floor5(l.p) } : {}) })),
        };
      }),
    })),
  };
}
