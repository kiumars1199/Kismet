// "Check a bet" for Kalshi (Dec 22): a pasted Kalshi link only worked when the same bet was on Polymarket too, and the word search read Polymarket
// only. These find the Kalshi bet itself; a hit opens its own page (/m/kalshi:<ticker>).
import { plainLines } from "@/lib/search/typed";
import type { Store } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { apply } from "@/lib/filters/apply";
import { KALSHI_ID_PREFIX, kalshiPays, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import { parse, type ParsedQuery } from "@/lib/search/parse";
import { oddsAsked, teamsBy } from "@/lib/check/odds";
import { priceAsked, priceOff } from "@/lib/check/typed-price";
import { SEASON_WINS_SERIES } from "@/lib/kalshiTeams";
import { finished } from "@/lib/search/finish";
import { leagueTitle, seasonWins } from "@/lib/search/spelling";
import { eachOf, inTurns, severalAsked } from "@/lib/check/several";
import { LINE, spreadAsked, spreadOff } from "@/lib/check/spread";
import { winnerAsked, winnerIs } from "@/lib/check/winner";
import { byTotal, isGameTotal, justTotal, totalAsked, totalOff } from "@/lib/check/total";
import type { Market, Side, StoreMarket } from "@/lib/types";

export interface CheckHit { id: string; question: string; side_index: 0 | 1; outcome: string; pays: number | null }
export const MAX_HITS = 4;
/** A search written again with a word added must still fit the filter's 120 characters: a long one with "+6.5" in it was an error (Dec 26). */
const fitted = (q: string, more = ""): string => `${q.replace(/\s+/g, " ").trim().slice(0, 120 - more.length)}${more}`;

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
/** Dec 30: "lamar jackson" found nothing in the header, Check a bet, Alerts, My list and My bets, and his MVP bet was open at 1%. A list with no chance
 *  typed starts at 40%, by a bet's likelier side, and nobody was buying: Yes was the only side for sale. A name typed is that bet, whatever its chance. */
const ANY_CHANCE = { win_prob_floor_default: 0 };
const hit = (m: Market, s: Side): CheckHit => ({ id: m.id, question: kalshiTitle(m.question, s.outcome), side_index: s.side_index, outcome: "Kalshi", pays: kalshiPays(s.ask, m.fee_mult) });
const unique = (hits: CheckHit[]) => { const seen = new Set<string>(); return hits.filter((h) => h.pays !== null && !seen.has(h.question) && !!seen.add(h.question)).slice(0, MAX_HITS); };

/** A Kalshi link's bets: the one its ticker names, else the event's own bets (each team's "to win"), most likely first; of many, the ones nearest even. */
export function kalshiLinkHits(ks: Store, parts: string[]): CheckHit[] {
  const ids = parts.map((p) => `${KALSHI_ID_PREFIX}${p.toUpperCase()}`);
  for (const id of ids) {
    const m = ks.byId.get(id);
    if (m) return unique([hit(m, m.sides[0]!)]);
  }
  // by the ticker: a player's bet has the player between the event and the line ("KXNBAPTS-26DEC29CHIATL-CHITJONES30-15"), and a link to a game's points found nothing (Dec 29)
  const events = ids.filter((id) => id.includes("-")).map((id) => `${id}-`);   // not the series alone, which every game's bets begin with
  const of = ks.markets.filter((m) => events.some((id) => m.id.startsWith(id))).map((m) => ({ ask: m.sides[0]!.ask, ...hit(m, m.sides[0]!) })).filter((h) => h.pays !== null);
  // more than fit (a total's lines, a game's players): the ones nearest even. The likeliest four were "204 or more points", 1.04x (Dec 29)
  if (of.length > MAX_HITS) of.sort((a, b) => Math.abs(a.ask - 0.5) - Math.abs(b.ask - 0.5)).splice(MAX_HITS);
  return unique(of.map(({ ask: _ask, ...h }) => h).sort((a, b) => (a.pays ?? Infinity) - (b.pays ?? Infinity)));
}

/** The Kalshi list for a lookup that must answer fast: a fresh server is still building it (seconds), so after `ms` go on without it. */
export const kalshiSoon = async (load: Promise<Store | undefined>, ms = 600): Promise<Store | undefined> => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([load.catch(() => undefined), new Promise<undefined>((r) => { t = setTimeout(() => r(undefined), ms); })]).finally(() => clearTimeout(t));
};

/** What a search found may be kept by the browser for 30 seconds, but not when Kalshi's bets were not in hand (`whole` false: a fresh server still
 *  building its list, kalshiSoon): "celtics" typed again kept answering without Kalshi, though the list was there a second later (Jan 2). */
export const foundCache = (whole: boolean) => ({ "Cache-Control": whole ? "private, max-age=30" : "private, no-store" });

/** The side of a bet the words ask for. The likelier side was offered, so "joe burrow" gave "Joe Burrow not to score the first touchdown, 1.04x",
 *  "taylor over 80 yards" gave "79 or fewer", and "Utah" gave "Utah not to win", the favourite's bet a second time in worse words (Dec 24, Dec 26).
 *  Kalshi's Yes is the thing happening, which is what people type; "under", "not" and the like ask for No. A game's total has no such side: without
 *  "over" or "under" it stays the likelier one. A search for a payout, a chance or a side keeps the side that has it. */
const ASKS_NO = /\b(?:unders?|below|not|no(?!\.? ?\d|(?: rate)? (?:change|move))|fewer|less|lose|loses|won[’']?t|do(?:es)?n[’']?t)\b|\bu ?\d|\b(?:btc|bitcoin|eth|ethereum|sol|solana|xrp|doge|crypto)(?: go(?:es|ing)?)? down\b/i, ASKS_YES = /\b(?:overs?|above|more|at least)\b|\bo ?\d|\d\+/i;
/** 1 = No, 0 = Yes, undefined = the words don't say. */
export const askedIndex = (q: string): 0 | 1 | undefined => (ASKS_NO.test(q) ? 1 : ASKS_YES.test(q) ? 0 : undefined);
const sideAsked = (m: Market, s: Side, q: string, p: ParsedQuery): Side => {
  if (p.side || p.pays || p.chance || p.price) return s;
  const asked = askedIndex(q);
  if (asked === undefined && kalshiBetTypes(m).includes("totals")) return s;
  const want = m.sides[asked ?? 0];
  return want && kalshiPays(want.ask) !== null ? want : s;
};

/** "will the colts win", "colts beat bengals", "colts lose to bengals", "colts won't win", "colts to cover": who wins, said about one team. The likelier
 *  team's bet came first whoever was named, and "lose" or "upset" found nothing (Dec 26). `only`: nothing else fits ("lose", "won't").
 *  undefined = no such words, more than one team before them ("bengals colts ml"), or something else after ("colts win super bowl"). */
export function winSides(ks: Store, q: string, tz?: string): { bets: { market: StoreMarket; side: Side }[]; only: boolean } | undefined {
  const ask = winnerAsked(q, (s) => parse(s, { cities: ks.search.cities, tz }));
  if (!ask) return undefined;
  const f = FilterState.parse({ q: fitted(ask.rest, ask.cover ? " spread" : " moneyline"), tz, view: "markets", ...ANY_CHANCE, group_by_event: false, page_size: 200 });
  const bets: { market: StoreMarket; side: Side }[] = [];
  for (const { market } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    const is = winnerIs(market, market.sides[0]!.outcome, ask);
    if (is === "unclear") return undefined;
    const side = is ? market.sides[ask.not ? 1 : 0] : undefined;
    if (side && kalshiPays(side.ask) !== null) bets.push({ market, side });
  }
  if (ask.cover) bets.sort((a, b) => Math.abs((a.side.ask ?? 0) - 0.5) - Math.abs((b.side.ask ?? 0) - 0.5));   // the game's main line is the one near even
  return bets.length ? { bets, only: ask.lose || ask.not } : undefined;
}

const seasonBet = (m: StoreMarket) => SEASON_WINS_SERIES.test((m.kalshi_ticker ?? "").split("-")[0]!);
/** Kalshi sells totals and players' numbers in steps (223.5, 225.5; 20+, 25+), a sportsbook at any number: "blazers wizards over 224.5" found
 *  nothing (Dec 26). When the number typed has no bet, the nearest ones do, on the side typed. A game's own total comes before its players'. */
export function nearSides(ks: Store, q: string, tz?: string): { market: StoreMarket; side: Side }[] {
  const ask = totalAsked(q, (s) => parse(s, { cities: ks.search.cities, tz }));
  if (!ask) return [];
  const f = FilterState.parse({ q: fitted(ask.rest), tz, view: "markets", ...ANY_CHANCE, group_by_event: false, page_size: 200 });
  const near: { market: StoreMarket; side: Side; off: number; total: boolean }[] = [];
  for (const { market, side } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    if (ask.league && !isGameTotal(market)) continue;   // not "Taylor: 45+" yards
    const off = market.starts_at || seasonBet(market) ? totalOff(market, market.sides[0]!.outcome, ask) : undefined;
    if (off !== undefined) near.push({ market, side: sideAsked(market, side, `${ask.rest} ${ask.way === "u" ? "under" : ""}`, ask.read), off, total: isGameTotal(market) });
  }
  return near.sort(byTotal);
}

/** "bitcoin 92000", "sp500 6850" found nothing when Kalshi has no bet at that number (Dec 27): the nearest, the soonest to close first among those as near. */
export function priceSides(ks: Store, q: string, tz?: string): { market: StoreMarket; side: Side }[] {
  const ask = priceAsked(q);
  if (!ask) return [];
  const p = parse(ask.rest, { cities: ks.search.cities, tz });
  if (!p.text.length && !p.topics) return [];
  const f = FilterState.parse({ q: fitted(ask.rest), tz, view: "markets", ...ANY_CHANCE, group_by_event: false, page_size: 200 });
  const near: { market: StoreMarket; side: Side; off: number }[] = [];
  for (const { market, side } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    const off = priceOff(market.sides[0]!.outcome, ask);
    if (off !== undefined) near.push({ market, side: sideAsked(market, side, q, p), off });
  }
  return near.sort((a, b) => a.off - b.off || a.market.closes_at - b.market.closes_at);
}

/** "chiefs broncos over": the next game's totals on the side typed, the main one (nearest even) first. Players' yards and spreads say "over" too, and led
 *  (Dec 27). `side`: not said ("o/u"). undefined = not such a search. */
export function totalSides(ks: Store, q: string, tz?: string): { market: StoreMarket; side?: Side }[] | undefined {
  const rest = justTotal(q, (s) => parse(s, { cities: ks.search.cities, tz }));
  if (!rest) return undefined;
  const no = /\bunders?\b/i.test(q), way = no !== /\bovers?\b/i.test(q) ? Number(no) : undefined;
  const f = FilterState.parse({ q: fitted(rest, " total"), tz, view: "markets", ...ANY_CHANCE, group_by_event: false, page_size: 200 });
  const even = (m: StoreMarket) => Math.abs((m.sides[0]!.ask ?? 0) - 0.5);
  const bets = apply(ks, f, undefined, undefined, { quick: true }).rows.map((r) => r.market)
    .filter((m) => m.starts_at && isGameTotal(m) && (way === undefined || kalshiPays(m.sides[way]?.ask ?? null) !== null))
    .sort((a, b) => a.starts_at! - b.starts_at! || even(a) - even(b));
  return bets.length ? bets.map((market) => ({ market, side: way === undefined ? undefined : market.sides[way] })) : undefined;
}

/** Kalshi sells a spread as "James Madison wins by over 6.5". So a team's −6.5 is Yes on its own bet, and its +6.5 (it wins, or loses by less) is No on
 *  the other team's: "jmu +6.5" offered "James Madison to win by 7 or more", the opposite kind of bet (Dec 26). The line typed comes first, then the
 *  nearest ones. undefined = no spread was typed, or not clear on which team. */
export function spreadSides(ks: Store, q: string, tz?: string): { market: StoreMarket; side: Side }[] | undefined {
  const ask = spreadAsked(q, (x) => parse(x, { cities: ks.search.cities, tz }));
  if (!ask) return undefined;
  const f = FilterState.parse({ q: fitted(ask.rest, " spread"), tz, view: "markets", ...ANY_CHANCE, group_by_event: false, page_size: 200 });
  const found: { market: StoreMarket; side: Side; off: number }[] = [];
  for (const { market } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    const off = spreadOff(market, market.sides[0]!.outcome, ask);
    if (off === "either") return undefined;
    if (off === undefined) continue;
    const side = market.sides[ask.gives ? 0 : 1];
    if (side) found.push({ market, side, off });
  }
  return found.length ? found.sort((a, b) => a.off - b.off) : undefined;
}

/** "saints -3" when Kalshi has no spread on that game: the game itself. The 3 was looked for in every bet, and offered "Arizona to score 35 or fewer
 *  points" (Dec 26). The search as typed when it has no spread in it. */
export const withoutLine = (q: string): string => q.replace(LINE, " ").trim() || q;

/** "inflation over 3", "gas under 3.30": Kalshi's are "Above 3.0%", one bet a line. Only what was asked for: the line nearest the number typed first, the
 *  soonest to close among equals, and a line whose asked side nobody sells only when no other has one. Without this, "inflation under 3" led with "Above 3.6%" at 93x (Jan 1): nobody sold that
 *  one's No. `rows`: what the words found. undefined = no such number typed, or no such bets among them. */
const ABOVE = /\babove (-?)\$?([\d,]*\.?\d+)/i, LINE_ASKED = /\b(?:over|above|under|below|more than|less than) \$?(\d[\d,]*(?:\.\d+)?)/i;
function aboveSides(rows: readonly { market: StoreMarket }[], q: string): { market: StoreMarket; side: Side }[] | undefined {
  const n = LINE_ASKED.exec(q), no = ASKS_NO.test(q);
  if (!n) return undefined;
  const want = Number(n[1]!.replace(/,/g, ""));
  const found = rows.flatMap(({ market }) => {
    const line = ABOVE.exec(market.sides[0]!.outcome), side = market.sides[no ? 1 : 0];
    return line && side ? [{ market, side, off: Math.abs(Number(`${line[1]}${line[2]!.replace(/,/g, "")}`) - want) }] : [];
  });
  return found.length ? found.filter((x) => kalshiPays(x.side.ask) !== null).sort((a, b) => a.off - b.off || a.market.closes_at - b.market.closes_at) : undefined;
}

/** The Kalshi bets these words find, on the side they ask for. Words that name no bet ("nfl today", "tonights games") list who wins each game first,
 *  the most traded ones: they came in ticker order, so first-touchdown bets on players nobody typed filled the list (Dec 26). */
export function kalshiWordHits(ks: Store, typed: string, { tz }: { tz?: string } = {}): CheckHit[] {
  typed = seasonWins(leagueTitle(plainLines(typed)));
  const spread = unique((spreadSides(ks, typed, tz) ?? []).map((x) => hit(x.market, x.side)));
  if (spread.length) return spread;
  const q = withoutLine(typed);
  const who = winSides(ks, q, tz), asked = [...(who?.bets ?? []), ...(totalSides(ks, q, tz) ?? [])].flatMap((x) => (x.side ? [hit(x.market, x.side)] : []));
  if (who?.only) return unique(asked);
  const p = parse(q, { cities: ks.search.cities, tz });
  const { odds, filter: more } = oddsAsked(p);
  // "chiefs +150" when the Chiefs cost more now: their bet is what is meant, not the Broncos at +150. The route looks for the name alone when this finds nothing
  const filter = p.pays && p.text.length ? {} : more;
  const open = (!p.text.length || !!odds) && !p.sort;
  const f = FilterState.parse({ q, tz, view: "markets", ...ANY_CHANCE, group_by_event: false, page_size: open || LINE_ASKED.test(q) ? 200 : 12, ...filter, ...(open ? { sort: { key: "volume", dir: "desc" } } : {}) });
  const { rows } = apply(ks, f, undefined, undefined, { quick: true });
  // "arsenal chelsea underdog" offered Arsenal, the favorite, and "nfl underdogs" went on with players' yards (Dec 27)
  const teams = odds && teamsBy(rows.map((r) => r.market), odds);
  if (teams?.size) return unique(rows.flatMap((r) => (teams.has(r.market.id) ? [hit(r.market, r.market.sides[0]!)] : [])));
  if (open) rows.sort((a, b) => kalshiSearchRank(b.market) - kalshiSearchRank(a.market));
  const above = aboveSides(rows, q);
  if (above?.length) return unique([...asked, ...above.map((x) => hit(x.market, x.side))]);
  const hits = rows.map((r) => hit(r.market, sideAsked(r.market, r.side, q, p)));
  const twice = (h: CheckHit) => Number(/ not to win$/.test(h.question));   // "favorites tonight": the other team's own bet says the same, in better words
  const list = unique([...asked, ...hits.sort((a, b) => twice(a) - twice(b))]);
  if (list.length) return list;
  const near = nearSides(ks, q, tz), close = unique((near.length ? near : priceSides(ks, q, tz)).map((x) => hit(x.market, x.side)));
  if (close.length) return close;
  const several = severalAsked(typed);
  const each = several && eachOf(several.parts, (p) => { const team = teamHits(ks, p, tz); return team.length || several.teams ? team : kalshiWordHits(ks, p, { tz }); }, several.any);
  const both = each ? unique(inTurns(each)) : [];
  const whole = both.length ? undefined : finished(typed);
  return whole ? kalshiWordHits(ks, whole, { tz }) : both;
}
/** When these words are a team and nothing else: that team to win. */
const teamHits = (ks: Store, word: string, tz?: string): CheckHit[] => unique((winSides(ks, `${word} ml`, tz)?.bets ?? []).map((x) => hit(x.market, x.side)));
