// "Check a bet" for Kalshi (Dec 22): a pasted Kalshi link only worked when the same bet was on Polymarket too, and the word search read Polymarket
// only. These find the Kalshi bet itself; a hit opens its own page (/m/kalshi:<ticker>).
import type { Store } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { apply } from "@/lib/filters/apply";
import { KALSHI_ID_PREFIX, kalshiPays, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import { parse, type ParsedQuery } from "@/lib/search/parse";
import type { Market, Side } from "@/lib/types";

export interface CheckHit { id: string; question: string; side_index: 0 | 1; outcome: string; pays: number | null }
export const MAX_HITS = 4;

/** The checker's word search, both sites in one short list.
 *  - "kalshi": a visitor who can open a Kalshi bet's page (signed in, or accounts off): Kalshi first, Polymarket fills the rest.
 *  - "poly": signed out. A Kalshi bet's page needs an account, so the bets that can be checked right here come first. But one place is
 *    always kept for Kalshi's best match: before Dec 24, four Polymarket rows filled the list and the bet shown on the front page
 *    ("Colts at Texans") could not be found by its own team names. */
export function mergeHits(kalshi: CheckHit[], poly: CheckHit[], lead: "kalshi" | "poly"): CheckHit[] {
  if (lead === "kalshi") return [...kalshi, ...poly].slice(0, MAX_HITS);
  const keep = Math.min(1, kalshi.length);
  return [...poly.slice(0, MAX_HITS - keep), ...kalshi].slice(0, MAX_HITS);
}

/** The title already names the side; the right-hand word names the site. */
const hit = (m: Market, s: Side): CheckHit => ({ id: m.id, question: kalshiTitle(m.question, s.outcome), side_index: s.side_index, outcome: "Kalshi", pays: kalshiPays(s.ask, m.fee_mult) });
const unique = (hits: CheckHit[]) => { const seen = new Set<string>(); return hits.filter((h) => h.pays !== null && !seen.has(h.question) && !!seen.add(h.question)).slice(0, MAX_HITS); };

/** A Kalshi link's bets: the one its ticker names, else the event's own bets (each team's "to win"), most likely first. */
export function kalshiLinkHits(ks: Store, parts: string[]): CheckHit[] {
  const ids = parts.map((p) => `${KALSHI_ID_PREFIX}${p.toUpperCase()}`);
  for (const id of ids) {
    const m = ks.byId.get(id);
    if (m) return unique([hit(m, m.sides[0]!)]);
  }
  const of = ks.markets.filter((m) => ids.includes(m.event_id));
  return unique(of.map((m) => hit(m, m.sides[0]!)).sort((a, b) => (a.pays ?? Infinity) - (b.pays ?? Infinity)));
}

/** The Kalshi list for a lookup that must answer fast: a fresh server is still building it (seconds), so after `ms` go on without it. */
export const kalshiSoon = async (load: Promise<Store | undefined>, ms = 600): Promise<Store | undefined> => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([load.catch(() => undefined), new Promise<undefined>((r) => { t = setTimeout(() => r(undefined), ms); })]).finally(() => clearTimeout(t));
};

/** The side of a bet the words ask for. The likelier side was offered, so "joe burrow" gave "Joe Burrow not to score the first touchdown, 1.04x",
 *  "taylor over 80 yards" gave "79 or fewer", and "Utah" gave "Utah not to win", the favourite's bet a second time in worse words (Dec 24, Dec 26).
 *  Kalshi's Yes is the thing happening, which is what people type; "under", "not" and the like ask for No. A game's total has no such side: without
 *  "over" or "under" it stays the likelier one. A search for a payout, a chance or a side keeps the side that has it. */
const ASKS_NO = /\b(?:under|below|not|no(?!\.? ?\d)|fewer|less|lose|loses|won'?t|doesn'?t)\b|\bu ?\d/i, ASKS_YES = /\b(?:over|above|more|at least)\b|\bo ?\d|\d\+/i;
const sideAsked = (m: Market, s: Side, q: string, p: ParsedQuery): Side => {
  if (p.side || p.pays || p.chance || p.price) return s;
  const no = ASKS_NO.test(q);
  if (!no && !ASKS_YES.test(q) && kalshiBetTypes(m).includes("totals")) return s;
  const want = m.sides[no ? 1 : 0];
  return want && kalshiPays(want.ask) !== null ? want : s;
};

/** The Kalshi bets these words find, on the side they ask for. Words that name no bet ("nfl today", "tonights games") list who wins each game first,
 *  the most traded ones: they came in ticker order, so first-touchdown bets on players nobody typed filled the list (Dec 26). */
export function kalshiWordHits(ks: Store, q: string, { tz }: { tz?: string } = {}): CheckHit[] {
  const p = parse(q, { cities: ks.search.cities, tz });
  const open = !p.text.length && !p.sort;
  const f = FilterState.parse({ q, tz, view: "markets", group_by_event: false, page_size: open ? 200 : 12, ...(open ? { sort: { key: "volume", dir: "desc" } } : {}) });
  const { rows } = apply(ks, f, undefined, undefined, { quick: true });
  if (open) rows.sort((a, b) => kalshiSearchRank(b.market) - kalshiSearchRank(a.market));
  const hits = rows.map((r) => hit(r.market, sideAsked(r.market, r.side, q, p)));
  const twice = (h: CheckHit) => Number(/ not to win$/.test(h.question));   // "favorites tonight": the other team's own bet says the same, in better words
  return unique(hits.sort((a, b) => twice(a) - twice(b)));
}
