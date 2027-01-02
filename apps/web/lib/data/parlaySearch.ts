// The Parlay page's search (Marc, Dec 24: "I can't search for a parlay, I can just add from the givens"): every open game bet the words find, not
// only today's 30, grouped by game with "who wins" first. One site per answer (a parlay is placed on one): `site`, where the
// parlay's bets already are, else Kalshi; the other one only when that finds nothing.
import { otherSchoolsLast } from "@/lib/collegeTeams";
import { plainLines } from "@/lib/search/typed";
import { fullTitle } from "@/lib/card";
import { betQuote } from "@/lib/betFigures";
import { legOf, pastDated } from "@/lib/combos";
import { apply, nowFor } from "@/lib/filters/apply";
import { nearLines } from "@/lib/filters/nearLines";
import { sideTyped } from "@/lib/filters/sideTyped";
import { FilterState } from "@/lib/filters/state";
import { namedSides } from "@/lib/check/named-side";
import { askedIndex, nearSides, spreadSides, totalSides, winSides, withoutLine } from "@/lib/check/kalshi-find";
import { oddsAsked, polySidesBy, teamsBy } from "@/lib/check/odds";
import { fullTeams, phraseFirst } from "@/lib/check/phrase-first";
import { wordsOf } from "@/lib/check/spread";
import { polyWinner, winnerAsked } from "@/lib/check/winner";
import { PART_WINNER } from "@/lib/partWinner";
import { finished } from "@/lib/search/finish";
import { leagueTitle, seasonWins } from "@/lib/search/spelling";
import { eachOf, inTurns, severalAsked } from "@/lib/check/several";
import { sportLabel } from "@/lib/ice-home";
import { kalshiTitle } from "@/lib/kalshiHome";
import type { Side, StoreMarket } from "@/lib/types";
import { gameId } from "./gameId";
import { isGameMarket } from "./honestCombos";
import { honestBetOk } from "./honest";
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import { anyGame, mostTraded } from "@/lib/search/anyGame";
import { parse, removeChip } from "@/lib/search/parse";
import { gameNicknamed, nicknamed } from "@/lib/kalshiTeams";
import { kalshiGameKey, type ParlayBet } from "./parlayBets";
import type { Store } from "./store";

export const SEARCH_GAMES = 8, SEARCH_PER_GAME = 8, SEARCH_ROWS = 3_000;
const WINNER = /^kalshi:KX[A-Z0-9]+(GAME|MATCH|FIGHT)-/;

/** Both sides of a market, but not a Kalshi "Not Denver": Denver's opponent has a market of its own that says it plainly. */
const sidesOf = (m: StoreMarket, kalshi: boolean): Side[] => kalshi ? m.sides.filter((s) => !/^not /i.test(kalshiTitle(m.question, s.outcome)) && !/\bnot to\b/i.test(kalshiTitle(m.question, s.outcome))) : [...m.sides];

export interface ParlayFound {
  bets: ParlayBet[];
  /** `next`: no open game closes when asked ("lakers tonight"), and these are the ones that are open. `other`: the words are about bets that aren't sports. */
  why?: "next" | "other";
}
/** Dec 30: "lakers tonight" said "No open games match" though they play tomorrow, and "bitcoin" to try a team's name. */
export function parlaySearch(base: Store, q: string, ks?: Store, site: "kalshi" | "polymarket" = "kalshi", tz?: string): ParlayFound {
  const bets = searchParlayBets(base, q, ks, site, tz);
  if (bets.length) return { bets };
  const flat = plainLines(q), p = parse(flat, { cities: base.search.cities, tz }), when = p.chips.filter((c) => c.kind === "time");
  if (p.closes && when.length && !when.some((c) => c.label.startsWith("NFL"))) {
    const next = searchParlayBets(base, when.reduce(removeChip, flat), ks, site, tz);
    if (next.length) return { bets: next, why: "next" };
  }
  const f = FilterState.parse({ q: flat, tz, view: "markets", group_by_event: false, win_prob_min: 0, page_size: 20 });
  const found = [ks, base].map((s) => (s ? apply(s, f, undefined, undefined, { quick: true }).rows : [])).find((rows) => rows.length);
  return found?.every((x) => x.market.category !== "sports") ? { bets, why: "other" } : { bets };
}

export function searchParlayBets(base: Store, q: string, ks?: Store, site: "kalshi" | "polymarket" = "kalshi", tz?: string): ParlayBet[] {
  q = plainLines(q);
  const poly = () => find(base, q, false, tz), kal = () => (ks ? find(ks, q, true, tz) : []);
  const first = site === "kalshi" ? kal() : poly();
  const found = first.length ? first : site === "kalshi" ? poly() : kal();
  if (found.length) return found;
  // "chiefs cowboys", "chiefs and lakers": each one's bets, one after the other. All from one site: a parlay is placed on one
  const several = severalAsked(q);
  const eachOn = (store: Store | undefined, kalshi: boolean) => several && store && eachOf(several.parts, (p) => {
    const wins = !kalshi || winSides(store, `${p} ml`, tz)?.bets.length ? find(store, `${p} ml`, kalshi, tz) : [];
    return wins.length || several.teams ? wins : find(store, p, kalshi, tz);
  }, several.any);
  const each = site === "kalshi" ? eachOn(ks, true) ?? eachOn(base, false) : eachOn(base, false) ?? eachOn(ks, true);
  if (!ks && !each) return found;
  const whole = each?.some((x) => x.length) ? undefined : finished(q);
  if (whole) return searchParlayBets(base, whole, ks, site, tz);
  if (!each) return [];
  const seen = new Set<string>();
  return each.flat().filter(({ leg }) => { const id = `${leg.market_id}/${leg.side_index}`; return !seen.has(id) && !!seen.add(id); });
}

/** "jon jones" also finds Chris JONes, whose game was sooner and came first (Dec 27): bets with every word typed as a word of their own go before those with
 *  only the start of one. The order is kept otherwise. */
function wholeFirst<T extends { market: StoreMarket }>(rows: readonly T[], words: readonly string[]): T[] {
  if (!words.length) return [...rows];
  // a nickname, "kings": that team's games before cricket's Canterbury Kings (Dec 29)
  const place = rows.map(({ market: m }) => { if (nicknamed(m.kalshi_ticker, words) || gameNicknamed(m, words)) return 0; const own = new Set(wordsOf(`${m.question} ${m.event} ${m.sides[0]?.outcome ?? ""}`)); 
    // a word that is nowhere in it was found by the team's full name: "kansas city chiefs" put "Chiefs vs. Chargers" after a signing bet (Dec 31)
    return words.every((w) => own.has(w) || ![...own].some((o) => o.startsWith(w))) ? 1 : 2; });
  return [0, 1, 2].flatMap((n) => rows.filter((_, i) => place[i] === n));
}

/** The list is by closing time, so "chiefs" began with "Tyreek Hill to sign with the Chiefs" (1%), over by New Year, and their game came after (Dec 31):
 *  games first, then the bets on a season, an award or a signing. */
const oneGame = (m: StoreMarket) => !!m.starts_at || / (?:vs\.?|at|@) /i.test(m.event);
const gamesFirst = <T extends { market: StoreMarket }>(rows: readonly T[]): T[] => [...rows.filter((r) => oneGame(r.market)), ...rows.filter((r) => !oneGame(r.market))];

/** A game's spread or total (not a half's, a team's or a player's), and how far it is from even: Kalshi sells a dozen of each. */
interface Line { kind: "spreads" | "totals"; off: number }
function lineOf(m: StoreMarket): Line | undefined {
  const types = kalshiBetTypes(m), kind = types.includes("spreads") ? "spreads" : types.includes("totals") ? "totals" : undefined;
  return kind && kalshiSearchRank(m) === 1 ? { kind, off: Math.abs((m.sides[0]!.ask ?? 0) - 0.5) } : undefined;
}
/** After who wins, "bulls hawks" listed six totals nearly sure to happen ("208 or more points", 94%) and no spread (Dec 29). The game's main spread and total,
 *  the ones nearest even, come first now, then the next of each in turn with the other bets. */
function mainFirst<T extends { winner: boolean; asked: number; line?: Line }>(bets: T[]): T[] {
  if (!bets.some((b) => b.line)) return bets;
  const top = bets.filter((b) => b.winner || b.asked === 2), rest = bets.filter((b) => !b.winner && b.asked !== 2);
  const of = (kind: Line["kind"]) => rest.filter((b) => b.line?.kind === kind).sort((a, b) => b.asked - a.asked || a.line!.off - b.line!.off);
  return [...top, ...inTurns([of("spreads"), of("totals"), rest.filter((b) => !b.line)])];
}

function find(store: Store, typed: string, kalshi: boolean, tz?: string): ParlayBet[] {
  const now = nowFor(store);
  if (kalshi) typed = seasonWins(leagueTitle(typed));   // "arsenal to win the premier league" is not one of its games (Dec 31)
  // "jmu +6.5": that spread and the nearest ones, on the side typed, a "not to win by" included (Dec 26: it listed the opposite bets)
  const line = kalshi ? spreadSides(store, typed, tz) : undefined, q = kalshi && !line ? withoutLine(typed) : typed;
  // "underdogs", "over 60%", "safe bets": both sides of each bet found were listed, so "underdogs" began with the favorite and "over 60%" had 42% bets. "long shots" and
  // "+150" found nothing: only a bet's likelier side was looked at (Dec 27)
  const p = parse(q, { cities: store.search.cities, tz }), chance = p.chance ?? p.price;
  const within = (x: number, r: [number, number] | undefined) => !r || (x >= r[0] && x <= r[1]);
  const asks = oddsAsked(p), { odds, filter } = kalshi ? asks : { odds: undefined, filter: asks.odds ? { market_types: ["moneyline" as const] } : {} };
  // Dec 29: the first 200 bets are one or two NBA games once their players' bets are open, so "nba tonight" left the other games out
  // Dec 30: Lamar Jackson as MVP at 1% "matched no open games". A list with no chance typed starts at 40%, by a bet's likelier side, and here that was the
  // only side for sale. Someone who types a name wants that bet, whatever its chance
  const page = apply(store, { ...FilterState.parse({ q, tz, view: "markets", group_by_event: false, win_prob_min: 0, ...filter, sort: { key: "closes", dir: "asc" } }), page_size: SEARCH_ROWS }, undefined, undefined, { quick: true });
  // "will the colts win", "colts lose": that team's bet first (it was the likelier team's); "taylor over 80": the over first (Dec 26)
  const who = kalshi && !line ? winSides(store, q, tz) : undefined, totals = kalshi && !line && !who ? totalSides(store, q, tz) : undefined, named = new Set((who?.bets ?? totals)?.map((b) => b.market.id)), way = kalshi ? askedIndex(q) : undefined;
  // "blazers wizards over 224.5": no such bet, so the nearest totals
  // and for "lakers over 220" when 220.5 is open at no real price: the nearest that can be bought (Jan 2: it found nothing)
  const spread = line ?? (kalshi ? (who || page.rows.length ? undefined : nearSides(store, q, tz)) : page.rows.some((x) => honestBetOk(x.market, now)) ? undefined : nearLines(store, q, tz, (m) => honestBetOk(m, now))?.rows);
  const teams = odds && teamsBy(page.rows.map((x) => x.market), odds);
  // Polymarket's bets (Dec 31): "ravens -3.5" listed "Bengals to win, or lose by 3 or less" and "lakers lose" the Lakers to win. The side typed, as on All bets;
  // with only a team typed, that team's side of each bet before the other
  const read = (x: string) => parse(x, { cities: store.search.cities, tz });
  // "ohio state" began with Ohio's game against North Dakota State: the words together before the words apart (Jan 1)
  const asRead = p.text.join(" ").replace(/ st$/, " state");
  // and only those for a State or a Tech: Ohio State's games had no real price yet, so the list was Ohio's, another school's (Jan 2)
  const titled = ({ market: m }: { market: StoreMarket }) => `${m.question} | ${m.event} | ${fullTeams(m)}`, own = / (?:state|tech)$/.test(asRead) && page.rows.some((x) => titled(x).toLowerCase().includes(asRead));
  const asTyped = <T extends { market: StoreMarket }>(rows: readonly T[]) => (kalshi ? rows : own ? rows.filter((x) => titled(x).toLowerCase().includes(asRead)) : otherSchoolsLast(phraseFirst(rows, asRead, titled), asRead));
  const typedSide = kalshi ? undefined : sideTyped(q, p.text.join(" "), page.rows.map((x) => x.market), read, (m) => honestBetOk(m, now));
  const bySide = kalshi || !asks.odds ? undefined : polySidesBy(page.rows.map((x) => x.market), asks.odds);
  // soccer has a bet for each team: "arsenal" began with "Ipswich Town to win or draw"
  const team = kalshi || typedSide ? undefined : winnerAsked(`${q} win`, read);
  const ownSide = (m: StoreMarket): number | null => {
    const w = team && m.market_type === "moneyline" ? polyWinner(m, team) : undefined;
    if (w !== undefined) return w;
    // a draw, or a signing ("Will Tyreek Hill sign with the Colts"): behind the team's own win
    return team && m.market_type === "moneyline" && /^yes$/i.test(m.sides[0]!.outcome) ? null : namedSides([{ market: m, side: m.best }], q)[0]!.side.side_index;
  };
  const games = new Map<string, (ParlayBet & { winner: boolean; asked: number; line?: Line })[]>();
  // a chance or a payout was typed: the likeliest first, as before
  const byLine = kalshi && !spread && !totals && !chance && !p.pays && !odds;
  const seen = new Set<string>();
  for (const { market: m, side } of spread ?? [...(who?.bets ?? totals ?? []), ...(who?.only ? [] : asTyped(wholeFirst(gamesFirst(anyGame(p) ? mostTraded(page.rows, (m) => (kalshi ? kalshiGameKey(m) : gameId(m).key)) : page.rows), p.text)).map((x) => ({ market: x.market, side: undefined })))]) {
    if (seen.has(m.id) || (teams && !teams.has(m.id)) || !(kalshi ? m.category === "sports" : isGameMarket(m) || (m.category === "sports" && PART_WINNER.test(m.question))) || !honestBetOk(m, now)) continue;
    seen.add(m.id);
    if ((m.starts_at ?? Infinity) <= now || pastDated(`${m.question} ${m.event}`, now, m.closes_at)) continue;
    const game = kalshi ? kalshiGameKey(m) : gameId(m).key;
    if (games.size >= SEARCH_GAMES && !games.has(game)) continue;   // only the first games are shown
    const n = bySide?.get(m.id), typed = bySide ? (n === undefined ? null : m.sides[n]!) : typedSide?.(m), own = kalshi || typed || anyGame(p) ? undefined : ownSide(m);
    if (typed === null) continue;   // the opposite of the bet typed
    for (const s of side ? [side] : typed ? [typed] : teams ? [m.sides[0]!] : sidesOf(m, kalshi)) {
      const pay = betQuote(m, s);
      if (pay.pays === null || !Number.isFinite(pay.pays) || pay.pays < 1.05 || pay.ask === null || !(pay.ask > 0 && pay.ask < 1) || !(s.win_prob_low > 0)) continue;
      if (!within(pay.ask, chance) || !within(pay.pays, p.pays)) continue;
      const bet = {
        leg: legOf(m, s), title: kalshi ? kalshiTitle(m.question, s.outcome) : fullTitle(m, s), game, sport: sportLabel(m), closes_at: m.closes_at, kalshi,
        ...(kalshi && !m.starts_at ? { undated: true } : {}),   // no start time known: closes_at is Kalshi's settlement deadline, weeks after the game
        // "kelce td" began with "not Travis Kelce" (Dec 26): unless a No was typed, the bet itself. A total has no such side.
        asked: named.has(m.id) || typed ? 2 : own !== undefined ? Number(s.side_index === own) : Number(way === undefined && kalshiBetTypes(m).includes("totals") || s.side_index === (way ?? 0)),
        line: byLine ? lineOf(m) : undefined,
        winner: kalshi ? WINNER.test(m.event_id) : m.market_type === "moneyline",
      };
      const list = games.get(game);
      if (list) list.push(bet); else games.set(game, [bet]);
    }
  }
  return [...games.values()].slice(0, SEARCH_GAMES).flatMap((bets) => mainFirst(bets
    .sort((a, b) => (spread || (totals && a.asked === 2 && b.asked === 2) ? 0 : Number(b.asked === 2) - Number(a.asked === 2) || Number(b.winner) - Number(a.winner) || b.asked - a.asked || b.leg.q_low - a.leg.q_low)))
    .slice(0, SEARCH_PER_GAME)
    .map(({ winner: _w, asked: _a, line: _l, ...b }): ParlayBet => (bets.length > SEARCH_PER_GAME ? { ...b, more: true } : b)));
}
