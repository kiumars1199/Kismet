// F1: the JSON /api/check returns. A pure function of (market, side, price, stake): nothing about the caller goes in,
// so two accounts get byte-identical bodies (test/check-api.test.ts).
import { gameId } from "@/lib/data/gameId";
import { fullTitle } from "@/lib/card";
import { plainBasis } from "@/components/market/labels";
import { venueLinks, type VenueId } from "@/lib/venues/guides";
import { baseOf, compute, type CheckBase, type CheckResult } from "./compute";
import { sideHasEdge } from "@/lib/data/edge";
import type { StoreMarket } from "@/lib/types";

export interface CheckResponse {
  market: { id: string; question: string; event: string; event_id: string; url: string; closes_at: number; category: string; niche: string; market_type: string; horizon_h: number; venue: "polymarket" | "polymarket-us"; links: { venue: VenueId; url: string | null }[] };
  /** Both sides' inputs, so switching side recomputes in the browser. `title`: this side's bet in plain words, as its card says it. */
  sides: { index: 0 | 1; outcome: string; title: string; base: CheckBase; basis: string }[];
  side: 0 | 1;
  result: CheckResult;
  /** T-cov2: this side is on today's Best bets (lib/data/edge.ts, the rule every surface uses). The other side never is. */
  has_edge: boolean;
  /** M2b: nothing validates today (lib/data/honest.ts), so a bet that isn't rated shows its plain chance line and no edge, return or score. */
  honest?: true;
  /** A Kalshi link: Kalshi's own price for each side of the matched market (0-1, null = none), from the ticker pasted. */
  kalshi?: { ticker: string; prices: { 0: number | null; 1: number | null } };
}

export function buildCheck(m: StoreMarket, sideIndex: 0 | 1, price: number | undefined, stake: number): CheckResponse | null {
  const s = m.sides.find((x) => x.side_index === sideIndex);
  if (!s) return null;
  const base = baseOf(m, s);
  return {
    market: {
      id: m.id, question: m.question, event: m.event, event_id: m.event_id, url: m.url, closes_at: m.closes_at, category: m.category, niche: m.niche,
      market_type: m.market_type, horizon_h: m.horizon_h, venue: m.venue === "us" ? "polymarket-us" : "polymarket", links: venueLinks(m),
    },
    sides: m.sides.map((x) => ({ index: x.side_index, outcome: x.outcome, title: fullTitle(m, x), base: baseOf(m, x), basis: plainBasis(m, x) })),
    side: sideIndex,
    result: compute(base, price ?? base.ask, stake),
    has_edge: sideHasEdge(m, s),
  };
}

/** What the combo checker needs to list a leg before it is scored: title, side, price, venue. No model numbers, so a lookup is not a check.
 *  `question` is the bet in plain words ("Singapore vs Brazil: 5 or more goals", not "O/U 4.5"), as a Kalshi leg's already is (Dec 24). */
export interface LegLookup {
  market: { id: string; question: string; event: string; event_id: string; /** the game, for a dated sports bet: Polymarket splits one game over several events */ game?: string };
  side: 0 | 1;
  outcome: string;
  price: number;                       // the card's price for this side (a fraction)
  venue: CheckBase["venue"];
}

export function buildLeg(m: StoreMarket, sideIndex: 0 | 1): LegLookup | null {
  const s = m.sides.find((x) => x.side_index === sideIndex);
  if (!s) return null;
  const base = baseOf(m, s);
  const game = m.category === "sports" ? gameId(m).key : "e:";   // "e:…": no game in its address, so its event says it all
  return { market: { id: m.id, question: fullTitle(m, s), event: m.event, event_id: m.event_id, ...(game.startsWith("e:") ? {} : { game }) }, side: sideIndex, outcome: s.outcome, price: base.ask, venue: base.venue };
}

/** /api/check/combo: per leg, only the inputs the combo view recomputes from (a Free check is one combo, not ten single checks). */
export interface ComboLegsResponse { legs: { m: string; side: 0 | 1; base: CheckBase; basis: string }[] }
