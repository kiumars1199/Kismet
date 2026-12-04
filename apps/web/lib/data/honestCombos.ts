// M4: combos built from the honest list. While no segment validates (lib/data/honest.ts honestList), the legs are the same
// real bets the home lists, ranked by chance: open, not started, a sane spread, a strike ladder counted once, and never
// two legs from one game. The chance that all legs win is the product of each leg's own chance (chanceOf: sharp fair chance
// where matched, else the market's own after fees); the payout is the product of each leg's payout after fees (betQuote).
// Nothing here says a combo is good value: lib/data/edge.ts stays the only "is this a pick" rule, and the validated-pick
// combos (lib/data/combos.ts pickCombos) are what run once a segment validates.
import { betQuote } from "@/lib/betFigures";
import { closesWithinDay, combo, legOf, pastDated, type Combo, type Leg } from "@/lib/combos";
import { chanceOf } from "@/lib/ice-home";
import type { Side, StoreMarket } from "@/lib/types";
import { collapseLadders, honestBetOk } from "./honest";
import { gameKey } from "./parlays";

export interface HonestLeg extends Leg { p: number; basis: "sharp" | "market"; game: string }
export interface HonestCombo extends Combo { items: HonestLeg[]; honest: true }

const MIN_LEG_PAYS = 1.05;   // a leg that pays almost nothing adds nothing to a combo
const MIN_LEG_CHANCE = 0.15;
const POOL = 30;             // top 30 legs by chance + top 30 by payout → at most 60C3 = 34,220 triples
export const HONEST_MIN_PAYS_CHANCE = 0.3;   // the payout side of the pool only takes legs with at least this chance

type Row = { market: StoreMarket; side: Side };

/** Every side that could be a leg right now: open, not started, a sane spread, not closing after a day, not dated in the past,
 *  priced (pays above 1.05x) and with a chance of at least 15%. Ladders collapse to the rung with the highest chance, and each
 *  game keeps its best-chance leg and its best-payout leg. */
export function honestLegs(markets: StoreMarket[], now: number): HonestLeg[] {
  const rows: Row[] = [];
  for (const m of markets) {
    if (!honestBetOk(m, now) || !closesWithinDay(m.closes_at, now) || pastDated(`${m.question} ${m.event}`, now, m.closes_at)) continue;
    for (const s of m.sides) {
      const q = betQuote(m, s);
      if (q.pays === null || q.pays < MIN_LEG_PAYS || q.ask === null || !(q.ask > 0)) continue;
      if (chanceOf(m, s).p < MIN_LEG_CHANCE) continue;
      rows.push({ market: m, side: s });
    }
  }
  const byGame = new Map<string, { chance?: HonestLeg; pays?: HonestLeg }>();
  const slot = (g: string) => byGame.get(g) ?? (byGame.set(g, {}), byGame.get(g)!);
  for (const { market: m, side: s } of collapseLadders(rows)) {
    const c = chanceOf(m, s);
    const game = gameKey(m);
    const leg: HonestLeg = { ...legOf(m, s), p: c.p, basis: c.basis, game };
    const g = slot(game);
    if (!g.chance || leg.p > g.chance.p) g.chance = leg;
    if (leg.p >= HONEST_MIN_PAYS_CHANCE && (!g.pays || payOf(leg) > payOf(g.pays))) g.pays = leg;
  }
  const all = [...byGame.values()].flatMap((g) => [g.chance, g.pays]).filter((l): l is HonestLeg => !!l);
  const uniq = [...new Map(all.map((l) => [`${l.market_id}:${l.side_index}`, l])).values()];
  const top = (key: (l: HonestLeg) => number) => [...uniq].sort((a, b) => key(b) - key(a)).slice(0, POOL);
  return [...new Map([...top((l) => l.p), ...top(payOf)].map((l) => [`${l.market_id}:${l.side_index}`, l])).values()];
}
const payOf = (l: Leg) => 1 / (l.ask + l.fee);

/** One game, whatever event or market it sits in: same game key (lib/data/parlays.ts gameKey) or same event id. */
export const sameGame = (a: Pick<HonestLeg, "game" | "event_id">, b: Pick<HonestLeg, "game" | "event_id">) => a.game === b.game || a.event_id === b.event_id;

function* choose<T>(xs: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) return yield acc;
  for (let i = start; i < xs.length; i++) yield* choose(xs, k, i + 1, [...acc, xs[i]!]);
}

/** Every two- and three-leg combo of those legs across different games, most likely first. The chance is the product of the
 *  legs' chances; `pays` is the product of their payouts after fees (lib/combos.ts comboPrice). `q` and `q_low` carry that one chance. */
export function honestCombos(legs: HonestLeg[]): { size: 2 | 3; combos: HonestCombo[] }[] {
  const out: { size: 2 | 3; combos: HonestCombo[] }[] = [];
  for (const size of [2, 3] as const) {
    const found: HonestCombo[] = [];
    for (const items of choose(legs, size)) {
      if (items.some((a, i) => items.some((b, j) => j > i && sameGame(a, b)))) continue;
      const ls = items.map((l) => ({ ...l, q: l.p, q_low: l.p }));
      const c = combo(ls);
      if (!(c.pays > 1)) continue;
      // no return and no "edge" on a combo of legs nothing validated: the numbers are the chance and the payout only
      found.push({ ...c, ret: 0, has_edge: false, items: ls, honest: true });
    }
    found.sort((a, b) => b.q_low - a.q_low);
    if (found.length) out.push({ size, combos: found });
  }
  return out;
}
