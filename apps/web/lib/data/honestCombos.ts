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
import { COMBO_TABS } from "@/lib/combo-tabs";
import { gameId, sameGameId, type GameId } from "./gameId";

export interface HonestLeg extends Leg { p: number; basis: "sharp" | "market"; game: string; gid: GameId }
export interface HonestCombo extends Combo { items: HonestLeg[]; honest: true }

const MIN_LEG_PAYS = 1.05;   // a leg that pays almost nothing adds nothing to a combo
const MIN_LEG_CHANCE = 0.15;
const POOL = 30;             // top 30 legs by chance + top 30 by payout → at most 60C3 = 34,220 triples
/** Per leg count, the combos kept: the 500 most likely. */
export const HONEST_PER_SIZE = 500;   // per combo size and per payout tab (lib/combo-tabs.ts)
/** A leg is a sports game market: a moneyline, spread or total. Never crypto, finance, politics or weather (an underlying shared across
 *  events correlates them), and never a prop (player, period or exact score). */
const GAME_MARKETS = new Set(["moneyline", "spreads", "totals"]);
export const isGameMarket = (m: Pick<StoreMarket, "category" | "market_type">) => m.category === "sports" && GAME_MARKETS.has(m.market_type);
export const HONEST_MIN_PAYS_CHANCE = 0.3;   // the payout side of the pool only takes legs with at least this chance

const payOf = (l: Leg) => 1 / (l.ask + l.fee);

type Row = { market: StoreMarket; side: Side };

/** Every side that could be a leg right now: open, not started, a sane spread, not closing after a day, not dated in the past,
 *  priced (pays above 1.05x) and with a chance of at least 15%. Ladders collapse to the rung with the highest chance, and each
 *  game keeps its best-chance leg and its best-payout leg. */
export function honestLegs(markets: StoreMarket[], now: number): HonestLeg[] {
  const rows: Row[] = [];
  for (const m of markets) {
    if (!isGameMarket(m) || !honestBetOk(m, now) || !closesWithinDay(m.closes_at, now) || pastDated(`${m.question} ${m.event}`, now, m.closes_at)) continue;
    for (const s of m.sides) {
      const q = betQuote(m, s);
      if (q.pays === null || !Number.isFinite(q.pays) || q.pays < MIN_LEG_PAYS || q.ask === null || !(q.ask > 0 && q.ask < 1)) continue;
      const p = chanceOf(m, s).p;
      if (!Number.isFinite(p) || p < MIN_LEG_CHANCE) continue;
      rows.push({ market: m, side: s });
    }
  }
  const byGame = new Map<string, { chance?: HonestLeg; pays?: HonestLeg }>();
  const slot = (g: string) => byGame.get(g) ?? (byGame.set(g, {}), byGame.get(g)!);
  for (const { market: m, side: s } of collapseLadders(rows)) {
    const c = chanceOf(m, s);
    const gid = gameId(m), game = gid.key;
    const leg: HonestLeg = { ...legOf(m, s), p: c.p, basis: c.basis, game, gid };
    const g = slot(game);
    if (!g.chance || leg.p > g.chance.p) g.chance = leg;
    if (leg.p >= HONEST_MIN_PAYS_CHANCE && (!g.pays || payOf(leg) > payOf(g.pays))) g.pays = leg;
  }
  const all = [...byGame.values()].flatMap((g) => [g.chance, g.pays]).filter((l): l is HonestLeg => !!l);
  const uniq = [...new Map(all.map((l) => [`${l.market_id}:${l.side_index}`, l])).values()];
  const top = (key: (l: HonestLeg) => number) => [...uniq].sort((a, b) => key(b) - key(a)).slice(0, POOL);
  return [...new Map([...top((l) => l.p), ...top(payOf)].map((l) => [`${l.market_id}:${l.side_index}`, l])).values()];
}

/** One game, whatever event, market or slug spelling it sits in (lib/data/gameId.ts), or the same event id. */
export const sameGame = (a: Pick<HonestLeg, "gid" | "event_id">, b: Pick<HonestLeg, "gid" | "event_id">) => a.event_id === b.event_id || sameGameId(a.gid, b.gid);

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
      if (!(c.pays > 1) || !Number.isFinite(c.pays) || !Number.isFinite(c.q_low)) continue;
      // no return and no "edge" on a combo of legs nothing validated: the numbers are the chance and the payout only
      found.push({ ...c, ret: 0, has_edge: false, items: ls, honest: true });
    }
    // capped per payout tab, not overall: the likeliest combos are the low-payout ones and would crowd the 5–10x and 10x+ tabs out
    found.sort((a, b) => b.q_low - a.q_low);
    const kept: HonestCombo[] = [];
    const per = new Map<number, number>();
    for (const c of found) {
      const b = COMBO_TABS.findIndex((t) => c.pays < t.max);
      const n = per.get(b) ?? 0;
      if (n < HONEST_PER_SIZE) { per.set(b, n + 1); kept.push(c); }
    }
    if (kept.length) out.push({ size, combos: kept });
  }
  return out;
}
