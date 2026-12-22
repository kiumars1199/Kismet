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
// Marc, Dec 10 (a filter took 1-2 s): the key runs three regexes, and the list asked for it for every open bet on every request.
// A store's markets and sides never change once built, so the key is kept per side object (a market's sides are its own). Only the rows a
// list reads are kept (Dec 11: the build no longer fills it for all 320k Kalshi sides, a third of a fresh server's Kalshi build).
const ladderMemo = new WeakMap<object, { m: object; k: string }>();
/** Ladder keys that more than one market of `markets` can have: the only ones the list's per-ladder counting has to track. A key
 *  no other market shares is a ladder of one, counted once whatever happens. Kept per market list (a store's never changes). */
const sharedMemo = new WeakMap<readonly object[], Set<string>>();
export function sharedLadderKeys(markets: readonly (Parameters<typeof ladderKey>[0] & { sides: readonly Pick<Side, "outcome" | "twin">[] })[]): Set<string> {
  let shared = sharedMemo.get(markets);
  if (shared) return shared;
  const owner = new Map<string, object>();
  shared = new Set();
  for (const m of markets) {
    let head: string | undefined;   // ladderKey's market part, worked out once for both sides
    for (const s of m.sides) {
      // not kept here: the list keeps the keys of the rows it reads (ladderKeyOf), a small part of a store's 320k Kalshi sides
      const memo = ladderMemo.get(s);
      const k = memo && memo.m === m ? memo.k : (head ??= ladderHead(m)) + stripNumbers(s.twin ?? s.outcome);
      const o = owner.get(k);
      if (o === undefined) owner.set(k, m);
      else if (o !== m) shared.add(k);
    }
  }
  sharedMemo.set(markets, shared);
  return shared;
}
/** ladderKey without the outcome: "event|type|period|question|". */
const ladderHead = (m: Parameters<typeof ladderKey>[0]): string =>
  `${m.event_id ?? ""}|${m.market_type ?? ""}|${m.derived?.period ?? ""}|${stripNumbers(m.question)}|`;
/** ladderKey(m, s), worked out once per (market, side) pair of objects. */
export function ladderKeyOf(m: Parameters<typeof ladderKey>[0], s: Pick<Side, "outcome" | "twin">): string {
  const hit = ladderMemo.get(s);
  if (hit && hit.m === m) return hit.k;
  const k = ladderKey(m, s);
  ladderMemo.set(s, { m, k });
  return k;
}

/** One row per ladder: the rung with the highest chance (the first on a tie), standing where the list's own sort put that rung.
 *  `moreInEvent` counts the rungs folded in (the row's "+N more in this game").
 *  A twin (side.twin: "B not to win" beside "A to win") is the same bet, not another rung: the cheaper of the two stays, the plain "A to win"
 *  on a tie, and it isn't counted as "more". */
export function collapseLadders<R extends { market: StoreMarket; side: Side }>(rows: R[]): (R & { moreInEvent: number })[] {
  const top = new Map<string, { row: R; p: number; n: number }>();
  for (const r of rows) {
    const k = ladderKeyOf(r.market, r.side);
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
  for (const r of rows) {
    const t = top.get(ladderKeyOf(r.market, r.side))!;
    if (t.row === r) out.push({ ...r, moreInEvent: t.n - 1 });
  }
  return out;
}
