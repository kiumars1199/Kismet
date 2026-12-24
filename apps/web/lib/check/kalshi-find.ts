// "Check a bet" for Kalshi (Dec 22): a pasted Kalshi link only worked when the same bet was on Polymarket too, and the word search read Polymarket
// only. These find the Kalshi bet itself; a hit opens its own page (/m/kalshi:<ticker>).
import type { Store } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { apply } from "@/lib/filters/apply";
import { KALSHI_ID_PREFIX, kalshiPays, kalshiTitle } from "@/lib/kalshiHome";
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
const hit = (m: Market, s: Side): CheckHit => ({ id: m.id, question: kalshiTitle(m.question, s.outcome), side_index: s.side_index, outcome: "Kalshi", pays: kalshiPays(s.ask) });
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

/** The Kalshi bets these words find, the likelier side of each. */
export function kalshiWordHits(ks: Store, q: string): CheckHit[] {
  const page = apply(ks, FilterState.parse({ q, view: "markets", group_by_event: false, page_size: 12 }));
  return unique(page.rows.map((r) => hit(r.market, r.side)));
}
