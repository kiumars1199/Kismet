// M2b: the honest list. While no segment validates (lib/zeroPicks noPicks: the scan flagged no tier-best row, the engine
// failed closed), the home lists the real open bets in each payout range, most likely winner first, and says so. This
// file holds the pure parts: the gate, which side of a market is the bet, and the ladder collapse. lib/data/edge.ts stays
// the only "is this a pick" rule: nothing here ever calls a bet a pick.
import { quotePays, rangePays } from "@/lib/betFigures";
import { chanceP } from "@/lib/ice-home";
import { noPicks } from "@/lib/zeroPicks";
import type { Market, Side, StoreMarket } from "@/lib/types";

/** The gate: true while nothing validates. The ranked-by-chance list takes the place of the (empty) picks list.
 *  The one signal the app already had (meta.tiers.best of the scan, lib/zeroPicks); when it turns positive the
 *  validated-pick path in lib/filters/apply.ts runs again by itself. */
export const honestList = (meta: Parameters<typeof noPicks>[0]): boolean => noPicks(meta);

/** A market whose quotes straddle more than this many points of price is not a price anyone should size a bet on
 *  ("after the cost of crossing the spread"): it stays out of the ranked list, not out of Search or All markets. */
export const HONEST_MAX_SPREAD = 0.1;

/** Is this market a bet at all right now: open, not started (the scan already hides in-progress games, #172; this is the
 *  second line), a sane two-sided price, and a spread worth crossing. */
export function honestBetOk(m: Pick<StoreMarket, "closes_at" | "hours_to_close" | "spread" | "derived">, now: number): boolean {
  return m.closes_at > now && !m.derived?.is_live && m.hours_to_close > 0 && !(m.spread > HONEST_MAX_SPREAD);
}

/** The side of a market that is the bet in a payout range: of the sides whose shown payout sits in [min, max), the one
 *  with the higher chance; with none in range, the higher-chance side (the range filter then drops the row).
 *  `byPayout` (the list is sorted by payout): the higher-payout side wins instead, so a no-range list can hold a 3x+ bet. */
export function honestSide(m: StoreMarket, range: { min?: number; max?: number }, byPayout = false): Side | undefined {
  let best: { s: Side; p: number; inRange: boolean } | undefined;
  for (const s of m.sides) {
    const pays = quotePays(m, s), shown = rangePays(m, s);
    if (pays === null || shown === null) continue;
    const inRange = (range.min === undefined || shown >= range.min) && (range.max === undefined || shown < range.max);
    const p = byPayout ? pays : chanceP(m, s);
    if (!best || (inRange && !best.inRange) || (inRange === best.inRange && p > best.p)) best = { s, p, inRange };
  }
  return best?.s;
}

/** A strike ladder is one bet. Rungs of one price ladder share the event, the market type and the wording of the question
 *  and of the outcome once the numbers are taken out: "Spread: Heat (-9.5)" / "(-10.5)" / "(-11.5)", "Bitcoin above $95,000"
 *  / "$96,000", "Exact Score: Uruguay 3 - 0 …" / "2 - 0 …". (lib/data/edge.ts ladder() is a different rule, one row per
 *  event, behind an off switch.) */
// A number that names a period (Set 1, 2nd half, Q1, H2, Map 3) is not a rung: it is a different bet and stays in the key.
const PERIOD_WORDS = "sets?|games?|maps?|quarters?|halves|half|innings?|periods?|rounds?|legs?|races?|matches|match|frames?";
const PERIOD_NUM = new RegExp(`\\b((?:${PERIOD_WORDS})\\s+\\d+(?![\\d.]*\\d)|\\d+(?:st|nd|rd|th)\\s+(?:${PERIOD_WORDS})|[qh]\\d)\\b`, "g");
// Marc, Dec 10 (a fresh server took 4 s to build the Kalshi bets): the same question and outcome wordings repeat across tens of
// thousands of Kalshi markets, so each wording is stripped once. The memo is dropped when it grows past STRIP_MAX.
const stripMemo = new Map<string, string>();
const STRIP_MAX = 400_000;
const stripNumbers = (s: string): string => {
  let r = stripMemo.get(s);
  if (r === undefined) {
    if (stripMemo.size >= STRIP_MAX) stripMemo.clear();
    stripMemo.set(s, (r = stripNumbersRaw(s)));
  }
  return r;
};
const stripNumbersRaw = (s: string) => {
  const kept: string[] = [];
  const rest = s.toLowerCase().replace(PERIOD_NUM, (x) => (kept.push(x.replace(/\s+/g, "")), " "));
  return rest.replace(/[-+]?\$?\d[\d,]*(?:\.\d+)?[km%]?/g, "#").replace(/\s+/g, " ").trim() + (kept.length ? `~${kept.join(",")}` : "");
};
export const ladderKey = (m: Pick<Market, "event_id" | "market_type" | "question"> & { derived?: { period?: string } }, s: Pick<Side, "outcome" | "twin">): string =>
  [m.event_id, m.market_type, m.derived?.period ?? "", stripNumbers(m.question), stripNumbers(s.twin ?? s.outcome)].join("|");
/** The ladder of each side of `markets`, as a number: `of(i, side)` for market i's side at that place. 0 = a ladder no other market shares (counted
 *  once whatever happens); the others run from 1 to `count`. Kept per market list (a store's never changes).
 *  Dec 26: a list of 165,000 Kalshi bets looked up ladderKey's long text for every bet on every filter tap, about half of the tap's work. */
export interface LadderNumbers { count: number; of: (i: number, side: number) => number }
type LadderMarket = Parameters<typeof ladderKey>[0] & { sides: readonly Pick<Side, "outcome" | "twin">[] };
const ladderMemo = new WeakMap<readonly object[], LadderNumbers>();
const LADDER_SLICE = 4000;
const WORDINGS = 2 ** 21;   // more wordings than a list can have (two a market): kind, question and outcome fit one exact number
/** ladderNumbers, stopping every LADDER_SLICE markets so the Kalshi build can let other requests run. */
export function* ladderSteps(markets: readonly LadderMarket[]): Generator<void, LadderNumbers> {
  const kept = ladderMemo.get(markets);
  if (kept) return kept;
  // A ladder never leaves its event, so an event with one market has none to share
  const events = new Map<string, number[]>();
  let sides = 0;
  const from = new Int32Array(markets.length);
  for (const [i, m] of markets.entries()) {
    const e = events.get(m.event_id);
    if (e) e.push(i); else events.set(m.event_id, [i]);
    from[i] = sides;
    sides += m.sides.length;
    if (i % LADDER_SLICE === LADDER_SLICE - 1) yield;
  }
  const no = new Int32Array(sides), keys = new Float64Array(sides);
  // Each wording (without its numbers) and each kind of bet as a number: joining them into one text for 330,000 sides was most of this work (Dec 26)
  const wordings = new Map<string, number>(), kinds = new Map<string, number>();
  const numberIn = (map: Map<string, number>, s: string): number => { let n = map.get(s); if (n === undefined) map.set(s, (n = map.size)); return n; };
  const wordingOf = (s: string) => numberIn(wordings, stripNumbers(s));
  const headOf = (m: LadderMarket) => numberIn(kinds, `${m.market_type ?? ""}|${m.derived?.period ?? ""}`) * WORDINGS + wordingOf(m.question);
  let count = 0, done = 0;
  for (const e of events.values()) {
    if (e.length > 1) {
      const first = new Map<number, number>();   // the first side seen of each ladder in this event, by its place
      for (const i of e) {
        const m = markets[i]!, head = headOf(m), a = from[i]!;
        for (let k = 0; k < m.sides.length; k++) {
          const s = m.sides[k]!, key = head * WORDINGS + wordingOf(s.twin ?? s.outcome), at = a + k;
          const o = first.get(key);
          keys[at] = key;
          if (o === undefined) first.set(key, at);
          else {
            if (o < a && !no[o]) no[o] = ++count;   // another market's side: one of this market's own comes later than `a`
            no[at] = no[o]!;
          }
        }
      }
      // two sides of one market with one key, met before another market joined them
      for (const i of e) {
        const m = markets[i]!, a = from[i]!;
        if (m.sides.length > 1 && !(no[a] && no[a + 1])) for (let k = 0; k < m.sides.length; k++) no[a + k] = no[first.get(keys[a + k]!)!]!;
      }
    }
    done += e.length;
    if (done >= LADDER_SLICE) { done = 0; yield; }
  }
  const out: LadderNumbers = { count, of: (i, side) => no[from[i]! + side]! };
  ladderMemo.set(markets, out);
  return out;
}
export function ladderNumbers(markets: readonly LadderMarket[]): LadderNumbers {
  const steps = ladderSteps(markets);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

type LadderRow = { market: StoreMarket; side: Side };
/** A ladder's likeliest bet sits on the edge of the payout range (90% pays 1.10x), so one tick of Kalshi's live price took it off Today and the whole
 *  ladder with it. A Kalshi bet this close to the edge carries its ladder's next bet (`next`): kalshiListBody (lib/data/respond.ts) shows that one
 *  when the live price drops the first, and never sends it to the browser. */
const EDGE = 1.03;
/** collapseLadders for rows in any order, their ladders given as numbers (0 = alone): what it keeps of the rows sorted by `cmp`, in no order. */
export function collapseNumbered<R extends LadderRow>(rows: R[], no: readonly number[], cmp: (a: R, b: R) => number, min?: number): (R & { moreInEvent: number; next?: LadderRow })[] {
  const out: (R & { moreInEvent: number; next?: LadderRow })[] = [], shared = new Map<number, R[]>();
  for (const [i, r] of rows.entries()) {
    const n = no[i]!;
    if (!n) { out.push({ ...r, moreInEvent: 0 }); continue; }
    const g = shared.get(n);
    if (g) g.push(r); else shared.set(n, [r]);
  }
  for (const g of shared.values()) {
    if (g.some((r) => r.side.twin)) { out.push(...collapseLadders(g.sort(cmp))); continue; }   // rare: which of two twins stays has rules of its own
    let top = g[0]!, p = chanceP(top.market, top.side);
    for (let k = 1; k < g.length; k++) {
      const r = g[k]!, q = chanceP(r.market, r.side);
      if (q > p || (q === p && cmp(r, top) < 0)) { top = r; p = q; }
    }
    const row: (typeof out)[number] = { ...top, moreInEvent: g.length - 1 };
    if (min !== undefined && top.market.kalshi_ticker && (rangePays(top.market, top.side) ?? Infinity) < min * EDGE) {
      let next: R | undefined, np = -1;
      for (const r of g) if (r.market !== top.market) { const q = chanceP(r.market, r.side); if (q < p && q > np) { next = r; np = q; } }   // at the same price it would leave the range too
      if (next) row.next = { market: next.market, side: next.side };
    }
    out.push(row);
  }
  return out;
}

/** One row per ladder: the rung with the highest chance (the first on a tie), standing where the list's own sort put that rung.
 *  `moreInEvent` counts the rungs folded in (the row's "+N more in this game").
 *  A twin (side.twin: "B not to win" beside "A to win") is the same bet, not another rung: the cheaper of the two stays, the plain "A to win"
 *  on a tie, and it isn't counted as "more". */
export function collapseLadders<R extends { market: StoreMarket; side: Side }>(rows: R[]): (R & { moreInEvent: number })[] {
  const top = new Map<string, { row: R; p: number; n: number }>();
  const keys = rows.map((r) => ladderKey(r.market, r.side));
  for (const [i, r] of rows.entries()) {
    const k = keys[i]!;
    const p = chanceP(r.market, r.side);
    const t = top.get(k);
    if (!t) top.set(k, { row: r, p, n: 1 });
    else {
      const twins = !!r.side.twin !== !!t.row.side.twin;
      if (!twins) t.n++;
      if (twins ? r.side.ask < t.row.side.ask || (r.side.ask === t.row.side.ask && !r.side.twin) : p > t.p) { t.row = r; t.p = p; }
    }
  }
  // Each kept row stays where the list's own sort put IT (audit, Dec 12): placing it at its ladder's first rung broke a "pays most"
  // order (the top rung pays most, the kept one is the likeliest and pays less).
  const out: (R & { moreInEvent: number })[] = [];
  for (const [i, r] of rows.entries()) {
    const t = top.get(keys[i]!)!;
    if (t.row === r) out.push({ ...r, moreInEvent: t.n - 1 });
  }
  return out;
}
