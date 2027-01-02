// The bets the Parlay page lists (T-parlay): today's open game bets, one per game (on Kalshi the favorite to win, else the likeliest side), Kalshi first, then by chance.
// Same source as the honest combos (honestLegs: open, not started, sane spread, closes within a day), so a leg here is a leg there.
// Each carries what the page needs and nothing else; the browser never gets the market file.
import { nowFor } from "@/lib/filters/apply";
import { fullTitle } from "@/lib/card";
import { sportLabel } from "@/lib/ice-home";
import { kalshiTitle } from "@/lib/kalshiHome";
import type { Leg } from "@/lib/combos";
import type { Store } from "./store";
import type { Side, StoreMarket } from "@/lib/types";
import { honestLegs } from "./honestCombos";
import { honestBetOk } from "./honest";
import { betQuote } from "@/lib/betFigures";
import { closesWithinDay, kalshiGameCode, legOf, MIN_LEGS } from "@/lib/combos";
import { inTurns } from "@/lib/check/several";
import { kalshiSearchRank } from "@/lib/kalshiGame";
import { kalshiFee } from "@/lib/kalshiHome";
import { LIST_WAIT_MS, liveQuotes, liveQuotesOn } from "./kalshi-live";

/** `title`: the bet in plain words, from the full market here (its sport decides "goals" or "points"; a saved leg alone cannot tell).
 *  `more`: the search found more bets on that game than it sends. */
export interface ParlayBet { leg: Leg; title: string; game: string; sport: string; closes_at: number; kalshi: boolean; undated?: boolean; more?: true }
export const PARLAY_LIST_MAX = 30;

const isKalshi = (l: Pick<Leg, "market_id" | "kalshi_ticker">) => l.market_id.startsWith("kalshi:") || !!l.kalshi_ticker;

const KALSHI_MIN_PAYS = 1.05, KALSHI_MIN_CHANCE = 0.15;   // the same floors as the honest legs (lib/data/honestCombos.ts)

/** One Kalshi game: the event code without its series ("KXNBAGAME-26DEC08SACDEN" and "KXNBATOTAL-26DEC08SACDEN" are one game), within its sport.
 *  A code with no teams is only a day: that bet goes by its own event (Dec 28: New York's high and Chicago's read as "bets from the same event"). */
export function kalshiGameKey(m: Pick<StoreMarket, "event_id" | "niche">): string {
  return `k:${m.niche}|${kalshiGameCode(m.event_id) ?? m.event_id.replace(/^kalshi:/, "")}`;
}

/** Today's Kalshi game bets (Marc, Dec 8: Kalshi is the main platform): sports, open, not started, starting within a day, priced, one per
 *  game: the favorite to win it. With a dozen spreads and totals open on a game, its likeliest bet was always one of those at 94%, so a day's NBA list read
 *  "Philadelphia not to win by 31 or more points" (Dec 29). A game whose favorite pays next to nothing, or with no such bet, gives its likeliest other bet. Same prices and chances as the Today cards (lib/data/kalshi-home.ts). */
export function kalshiParlayBets(ks: Store, now = nowFor(ks)): ParlayBet[] {
  const best = new Map<string, { m: StoreMarket; s: Side; wins: boolean }>();   // what the page shows is worked out for each game's one bet only, at the end
  for (const m of ks.markets) {
    if (m.category !== "sports" || !closesWithinDay(m.closes_at, now) || !honestBetOk(m, now)) continue;
    if (m.starts_at !== undefined && m.starts_at !== null && m.starts_at <= now) continue;
    const game = kalshiGameKey(m), winner = kalshiSearchRank(m) === 2 && !/^(?:tie|draw)$/i.test(m.sides[0]!.outcome);
    for (const s of m.sides) {
      if (!Number.isFinite(s.win_prob_low) || s.win_prob_low < KALSHI_MIN_CHANCE) continue;
      const cur = best.get(game), wins = winner && s.side_index === 0;   // "Atlanta to beat Chicago", not "Chicago not to win"
      if (cur && (cur.wins !== wins ? cur.wins : cur.s.win_prob_low >= s.win_prob_low)) continue;
      const q = betQuote(m, s);
      if (q.pays === null || !Number.isFinite(q.pays) || q.pays < KALSHI_MIN_PAYS || q.ask === null || !(q.ask > 0 && q.ask < 1)) continue;
      best.set(game, { m, s, wins });
    }
  }
  return [...best].map(([game, { m, s }]) => ({ leg: legOf(m, s), title: kalshiTitle(m.question, s.outcome), game, sport: sportLabel(m), closes_at: m.closes_at, kalshi: true }));
}

const byChance = (a: ParlayBet, b: ParlayBet) => b.leg.q_low - a.leg.q_low;
/** The leagues most people here bet on. */
const MAJOR = new Set(["nfl", "nba", "nhl", "mlb", "cfb"]);
/** The `max` games the list has room for: the major leagues' first, then the other sports in turns. By chance alone, 20 college basketball favorites left out
 *  the NBA's close games. */
function knownFirst(bets: ParlayBet[], max: number): ParlayBet[] {
  if (bets.length <= max) return bets;
  const turns = (list: ParlayBet[]) => { const by = new Map<string, ParlayBet[]>(); for (const b of list) by.set(b.sport, [...(by.get(b.sport) ?? []), b]); return by.size ? inTurns([...by.values()]) : []; };
  return [...turns(bets.filter((b) => MAJOR.has(b.leg.niche ?? ""))), ...turns(bets.filter((b) => !MAJOR.has(b.leg.niche ?? "")))].slice(0, max);
}

/** The Parlay list: Kalshi games when there are enough for a parlay (`ks`, the Today tab's Kalshi bets), else Polymarket's. Never both:
 *  a parlay is placed on one site, and the same game on two sites has no shared key (two bets on one game would move together). */
export function parlayBets(store: Store, max = PARLAY_LIST_MAX, ks?: Store): ParlayBet[] {
  const k = ks ? kalshiParlayBets(ks) : [];
  if (k.length >= MIN_LEGS) return knownFirst(k.sort(byChance), max).sort(byChance);
  const best = new Map<string, ParlayBet>();
  for (const l of honestLegs(store.markets, nowFor(store))) {
    if (!Number.isFinite(l.q_low) || !Number.isFinite(l.q) || !(l.closes_at && l.closes_at > 0)) continue;   // the parlay checker needs the cautious chance too
    const m = store.byId.get(l.market_id);
    const { p: _p, basis: _b, game, gid: _g, ...leg } = l;
    const cur = best.get(game);
    if (!cur || l.q_low > cur.leg.q_low) best.set(game, { leg, title: isKalshi(l) || !m ? kalshiTitle(l.question, l.outcome) : fullTitle(m, { outcome: l.outcome, side_index: l.side_index } as never), game, sport: m ? sportLabel(m) : "Sports", closes_at: l.closes_at, kalshi: isKalshi(l) });
  }
  return [...best.values()]
    .sort((a, b) => Number(b.kalshi) - Number(a.kalshi) || b.leg.q_low - a.leg.q_low)
    .slice(0, max);
}

/** The Kalshi bets at Kalshi's price right now, as their own cards show them (Dec 26: the Parlay page showed the crawl's, minutes old). One batched call,
 *  waited for as briefly as a search does; no answer keeps the crawled price. A bet nobody sells now, or that pays next to nothing, leaves the list.
 *  `sorted`: likeliest first again, as the list is (search keeps its own order). */
export async function parlayAtLivePrices(bets: ParlayBet[], { allow, sorted = false }: { allow?: () => Promise<boolean>; sorted?: boolean } = {}): Promise<ParlayBet[]> {
  const ticker = (b: ParlayBet) => b.leg.market_id.replace(/^kalshi:/, "");
  const ask = bets.filter((b) => b.leg.market_id.startsWith("kalshi:"));
  if (!ask.length || !liveQuotesOn()) return bets;
  const quotes = await liveQuotes(ask.map(ticker), { allow, waitMs: LIST_WAIT_MS, since: Math.max(0, ...ask.map((b) => b.leg.at ?? 0)) });
  if (!quotes.size) return bets;
  const out = bets.flatMap((b) => {
    const q = quotes.get(ticker(b)), l = b.leg;
    if (!q || !l.market_id.startsWith("kalshi:")) return [b];
    const price = l.side_index === 0 ? q.yes : q.no;
    if (price === null) return [];
    const fee = kalshiFee(price, l.fee / kalshiFee(l.ask));   // the bet's own fee, as a share of the standard one
    if (1 / (price + fee) < KALSHI_MIN_PAYS) return [];
    // no sportsbook chance: the chance is Kalshi's own price (lib/data/kalshi-home.ts kalshiSide), so it moves with it
    return [{ ...b, leg: { ...l, ask: price, fee, at: q.at, ...(l.q === l.ask ? { q: price } : {}), ...(l.q_low === l.ask ? { q_low: price } : {}) } }];
  });
  return sorted ? out.sort((a, b) => Number(b.kalshi) - Number(a.kalshi) || b.leg.q_low - a.leg.q_low) : out;
}
