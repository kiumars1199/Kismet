// Built parlays (owner, Dec 1): a bettor who picks a payout range ("2–3x") gets single bets that pay it AND parlays of
// 2–3 games whose payouts multiply into it (1.5x × 1.4x ≈ 2.1x). The same for everyone with the same filters (no
// personal picks): legs come from the user's own filters (sport, closing window, venue), best bets first, then any
// other game that fits. One leg per game (by event id): legs in one game move together and the simple product is wrong.
import { sideHasEdge } from "./edge";
import { combo, legOf, type Combo, type Leg } from "@/lib/combos";
import { apply } from "@/lib/filters/apply";
import type { FilterState } from "@/lib/filters/state";
import type { Store } from "./store";

export interface ParlayLeg extends Leg { value: boolean }   // value: a Best bet (priced below its chance after the fee)
export interface Parlay extends Combo { items: ParlayLeg[] }
export interface ParlaysResponse { parlays: Parlay[]; locked?: boolean }

export const PARLAYS = 3;
const POOL = 24;          // per source: 24 best-bet legs + 24 other legs → ≤ 17,296 triples, well under a millisecond each
const MIN_LEG_PAYS = 1.05;
const FAIR = 0.9;         // a leg's cautious chance is at least 90% of its price after fee

const ratio = (l: Leg) => l.q_low / (l.ask + l.fee);   // > 1: priced below our cautious chance
const paysOf = (l: Leg) => 1 / (l.ask + l.fee);

/** One game, whatever event it sits in: Polymarket splits a match over events ("Coventry vs. Ipswich", "… - More Markets",
 *  "Exact Score: Coventry 1 - 1 Ipswich"), whose slugs share the league-teams-date stem. Falls back to the event id. */
export const gameKey = (m: { slug: string; event_id: string }): string => /^(.+?-\d{4}-\d{2}-\d{2})/.exec(m.slug)?.[1] ?? `e:${m.event_id}`;

/** Legs for these filters (payout range left out: a leg pays less than the parlay), one per game, best value first. */
function legs(store: Store, f: FilterState, lo: number, hi: number): ParlayLeg[] {
  // a leg can pay up to the range's top; the least one worth having is one that three of could still reach the bottom
  // (with room: the others may pay more). Big ranges (5x+) also take legs down to a 30% chance, small ones keep the 40% floor.
  const least = Math.max(MIN_LEG_PAYS, Math.cbrt(lo) * 0.7);
  const base: FilterState = {
    ...f, pays_min: undefined, pays_max: undefined, page: 1, page_size: 200, group_by_event: false, sort: { key: "roi", dir: "desc" },
    ...(lo >= 5 && f.win_prob_min === undefined ? { win_prob_min: 0.3 } : {}),
  };
  const minChance = lo >= 5 ? 0.2 : 0.3;
  const games = new Set<string>();
  const add = (rows: ReturnType<typeof apply>["rows"]) => {
    const fresh: (ParlayLeg & { game: string })[] = [];
    for (const { market: m, side: s } of rows) {
      // T-cov2: "Best bet" on a leg is the one has-an-edge rule (lib/data/edge.ts), whatever tier the filters let in
      const l = { ...legOf(m, s), value: sideHasEdge(m, s), game: gameKey(m) };
      if (games.has(l.game) || fresh.some((x) => x.game === l.game) || !(l.ask > 0) || paysOf(l) < least || paysOf(l) >= hi) continue;
      // a fair-priced leg, not a bad one: its cautious chance near its price, and not a coin we know little about
      if (ratio(l) < FAIR || l.q_low < minChance) continue;
      fresh.push(l);
    }
    fresh.sort((a, b) => ratio(b) - ratio(a));
    // half the pool is the best value at any payout, half the best value among legs that pay enough for three of them
    // to reach the range (else a 5x+ ask gets only 1.3x favorites, whose triples top out near 2.5x)
    const strong = fresh.filter((l) => paysOf(l) >= Math.cbrt(lo) * 0.95);
    const kept = [...new Set([...strong.slice(0, POOL / 2), ...fresh.slice(0, POOL / 2), ...fresh.slice(POOL / 2)])].slice(0, POOL);
    kept.forEach((l) => games.add(l.game));
    return kept;
  };
  const best = add(apply(store, { ...base, view: "flags" }).rows);
  const other = add(apply(store, { ...base, view: "markets", side: "best", verdicts: undefined, tier: "all" }).rows);
  return [...best, ...other];
}

function* choose<T>(xs: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) return yield acc;
  for (let i = start; i < xs.length; i++) yield* choose(xs, k, i + 1, [...acc, xs[i]!]);
}

/** Up to PARLAYS parlays of 2–3 games paying within [pays_min, pays_max): most best-bet legs first, then best return;
 *  no leg in two of them, so three parlays mean three different picks. Empty when no range is chosen. */
export function buildParlays(store: Store, f: FilterState): Parlay[] {
  const lo = f.pays_min ?? 1, hi = f.pays_max ?? Infinity;
  if (lo <= 1 && hi === Infinity) return [];
  const pool = legs(store, f, lo, hi);
  const found: (Parlay & { n: number })[] = [];
  for (const size of [2, 3]) {
    for (const items of choose(pool, size)) {
      const c = combo(items);
      if (c.pays < lo || c.pays >= hi || new Set(items.map((l) => (l as ParlayLeg & { game: string }).game)).size < size) continue;
      found.push({ ...c, items: items.map(({ game: _g, ...l }: ParlayLeg & { game?: string }) => l), n: items.filter((l) => l.value).length });
    }
  }
  // good value first (the cautious chance beats the price), then the most best-bet legs, then the best return
  found.sort((a, b) => Number(b.has_edge) - Number(a.has_edge) || b.n / b.legs - a.n / a.legs || b.ret - a.ret);
  // no leg in two parlays (three parlays, three different picks); when that leaves fewer than three, a leg may come back
  // once (a thin range: better a second parlay sharing a game than none)
  const used = new Map<string, number>();
  const out: Parlay[] = [];
  for (const cap of [1, 2]) {
    for (const { n: _n, ...p } of found) {
      if (out.length >= PARLAYS) break;
      const keys = p.items.map((l) => `${l.market_id}:${l.side_index}`);
      if (keys.some((k) => (used.get(k) ?? 0) >= cap) || out.some((o) => o.items.every((l, i) => keys[i] === `${l.market_id}:${l.side_index}`) && o.legs === p.legs)) continue;
      keys.forEach((k) => used.set(k, (used.get(k) ?? 0) + 1));
      out.push(p);
    }
  }
  return out;
}
