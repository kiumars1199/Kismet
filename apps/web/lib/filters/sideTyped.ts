// The side of a bet a typed line or winner asks for, on Today. The list shows each bet's likelier side, so "tre jones over 14.5" gave "Not Tre Jones: 15+"
// and "lakers -5.5" gave "Not Los Angeles Lakers wins by over 5.5" (Dec 29). Check a bet and All bets have the same rules in lib/check/.
import { oddsAsked, polySidesBy } from "@/lib/check/odds";
import { polyCover, polySpread, polyTeam, spreadAsked, spreadOff, wordsOf } from "@/lib/check/spread";
import { partWinner, polyWinner, winnerAsked, winnerIs } from "@/lib/check/winner";
import { kalshiSearchRank } from "@/lib/kalshiGame";
import { PART_WINNER } from "@/lib/partWinner";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { MONEY_WAY, type ParsedQuery } from "@/lib/search/parse";
import { isNamedAnswer } from "@/lib/search/favoritesFirst";
import { plainLines } from "@/lib/search/typed";
import type { Side, StoreMarket } from "@/lib/types";

const UNDER = /\b(?:under|below|fewer|less|at most)\b|\bu ?\d/i, OVER = /\b(?:over|above|more|at least)\b|\bo ?\d/i;
/** A bet's Yes, by its label: "Over 229.5 points", "Tre Jones: 15+", "$92,000 or above"; "40° or below". Not a spread's "wins by over 5.5". */
const YES_OVER = /^(?!.*\bwins? by\b).*(?:\bover \$?\d|\d\+|\bor (?:above|more)\b|\babove \$?\d)/i, YES_UNDER = /\bor (?:below|less|fewer)\b|\b(?:under|below) \$?\d/i;

/** Polymarket's lines: named sides ("Over" / "Under"), or a Yes to a question ("Will Bitcoin be above $54,000", "3+ times"). "Between" is neither. */
const ASKS_OVER = /\b(?:above|over|more than|greater than|higher than|at least) \$?\d|\d\+|\bor (?:more|above|higher)\b|\breach \$?\d|\(HIGH\)|\bO\/U \d/i, ASKS_UNDER = /\b(?:below|under|less than|fewer than|lower than|at most|dip to) \$?\d|\bor (?:fewer|less|below|lower)\b|\(LOW\)/i;
function polySide(m: StoreMarket, under: boolean): Side | undefined {
  const named = m.sides.findIndex((s) => (under ? /^under\b/i : /^over\b/i).test(s.outcome));
  if (named >= 0) return m.sides[named];
  if (!/^yes$/i.test(m.sides[0]!.outcome) || /\bbetween\b/i.test(m.question)) return undefined;
  const more = ASKS_OVER.test(m.question), less = ASKS_UNDER.test(m.question);
  return more === less ? undefined : m.sides[more === under ? 1 : 0];
}
/** "kelce touchdown", "anytime td", "first touchdown scorer": the player scoring it. Most don't in one game, so the list was all "not to score" (Dec 31). */
const TOUCHDOWN = /\b(?:touchdowns?|tds?|scorers?)\b/i, SCORES_ONE = /\b(?:anytime|first|1st) (?:touchdown|td)\b/i, NOT = /\b(?:not|no|won[’']?t|doesn[’']?t)\b/i;

const BTTS = /\b(?:btts|both teams (?:to )?score)\b/i;

/** "arsenal 2-0" (Jan 2): that score was last, as "not 2-0", under two other Arsenal bets. Polymarket's "Exact Score: Arsenal FC 2 - 0 Ipswich Town FC?",
 *  its Yes, where the team named first has the first number ("arsenal lose 2-1": the lower one). undefined = no score typed, or no such bet open. */
const SCORE = /(?:^|\s)(\d{1,2})\s?[-–:]\s?(\d{1,2})(?=\s|$)/, EXACT = /^Exact Score:\s*(.+?)\s+(\d+)\s*-\s*(\d+)\s+(.+?)\?*$/;
export function scoreTyped(typed: string, words: string, found: readonly StoreMarket[], open: (m: StoreMarket) => boolean): Set<StoreMarket> | undefined {
  const s = SCORE.exec(typed);
  if (!s) return undefined;
  const pair = [Number(s[1]), Number(s[2])], low = Math.min(...pair), high = Math.max(...pair);
  const [mine, theirs] = /\blos(?:e|es|ing)\b/i.test(typed) ? [low, high] : /\b(?:wins?|winning|beats?)\b/i.test(typed) ? [high, low] : pair;
  const named = wordsOf(words).filter((w) => !/^\d+$/.test(w));
  const is = found.filter((m) => {
    const x = EXACT.exec(m.question);
    if (!x || !open(m)) return false;
    const home = new Set(wordsOf(x[1]!)), away = new Set(wordsOf(x[4]!)), first = named.find((w) => home.has(w) !== away.has(w));
    const reads = (a: number, b: number) => Number(x[2]) === a && Number(x[3]) === b;
    if (first === undefined) return named.some((w) => home.has(w)) && (reads(mine, theirs) || reads(theirs, mine));   // "barca 3-1" against Espanyol de Barcelona: whose 3?
    return home.has(first) ? reads(mine, theirs) : reads(theirs, mine);
  });
  return is.length ? new Set(is) : undefined;
}

export type SideTyped = typeof sideTyped;
/** "chiefs not to win super bowl" listed the Chiefs to win it: Kalshi's No is the bet asked for, on any of its bets that no other word decides (Dec 31).
 *  Not "no", which may be "no change" or "no. 1". */
const ASKS_NOT = /\b(?:not|will not|won[’']?t|doesn[’']?t|don[’']?t)\b/i;
/** "49ers win super bowl" listed them not to win it. Only for a prize with many names: a game's winner is read above. */
const TO_WIN = /\bwin\b/i;
/** Picks the side for each bet: a side, null = the opposite of the spread or the winner typed, so not listed, undefined = the words don't say.
 *  `words`: what the parser left as words, so "under 2x" and "over 60%" are not read as lines. `open`: whether a bet can be listed at all. */
export function sideTyped(typed: string, words: string, found: readonly StoreMarket[], read: (s: string) => ParsedQuery, open: (m: StoreMarket) => boolean): ((m: StoreMarket) => Side | null | undefined) | undefined {
  const by = asTyped(typed, words, found, read, open), asks = read(typed), named = wordsOf(words);
  const has = (m: StoreMarket, team: string) => { const own = polyTeam(m.niche, team); return named.some((w) => own.has(w)); };
  // "chiefs first half": who wins it was left out, its likelier-to-pay side being the Chargers' at 30% (Jan 2). The side of the team typed, as a whole game's winner is
  const part = !!asks.periods && !asks.marketTypes && !asks.side && named.length > 0;
  // "warriors over 110 points" was the Rockets' 110.5: the same number, of the team they play. "chiefs over 17.5 points" was their first half's (Jan 2)
  const number = /\d/.test(typed), line = number || /\b(?:points?|pts|team totals?)\b/i.test(typed);
  if (!part && !line) return by;
  return (m) => {
    const side = by?.(m);
    if (m.id.startsWith(KALSHI_ID_PREFIX) || side === null) return side;
    const [, team, half] = (line && TEAM_LINE.exec(m.question)) || [];
    if (half && number && !asks.periods && has(m, team!)) return null;
    if (team && !has(m, team) && (m.event ?? "").split(/ vs\.? /).some((t) => has(m, t))) return null;
    if (side === undefined && part && PART_WINNER.test(m.question) && open(m)) { const [a, b] = m.sides.map((s) => has(m, s.outcome)) as [boolean, boolean]; return a === b ? undefined : m.sides[a ? 0 : 1]!; }
    return side;
  };
}
/** "Chiefs Team Total: O/U 23.5", "Chiefs 1H Team Total: O/U 10.5": the team, and the half. */
export const TEAM_LINE = /^(.+?) (?:(\d[HQ]) )?Team Total: O\/U \d/;
function asTyped(typed: string, words: string, found: readonly StoreMarket[], read: (s: string) => ParsedQuery, open: (m: StoreMarket) => boolean): ((m: StoreMarket) => Side | null | undefined) | undefined {
  // "nba underdogs", "nfl favorites": teams to win, one a game, as Kalshi's list has them. Polymarket's began with "Warriors to win the 1st half" (Jan 1)
  const asks = read(typed), { odds } = oddsAsked(asks);
  if (odds) {
    const teams = polySidesBy(found.filter((m) => !m.id.startsWith(KALSHI_ID_PREFIX) && open(m)), odds);
    return teams.size === 0 ? undefined : (m) => { const n = teams.get(m.id); return m.id.startsWith(KALSHI_ID_PREFIX) ? undefined : n === undefined ? null : m.sides[n]!; };
  }
  if (asks.side === "favorite" || asks.side === "underdog") return undefined;   // of a spread or a total: the list's own side
  const spread = spreadAsked(plainLines(typed), read);
  if (spread) {
    const exact = new Set(found.filter((m) => m.id.startsWith(KALSHI_ID_PREFIX) && open(m) && spreadOff(m, m.sides[0]!.outcome, spread) === 0));
    // Polymarket's lines are all halves: "ravens -3" is its -2.5 and -3.5. With no such line, the team's side of the ones there are
    const poly = new Map(found.flatMap((m) => { const x = m.id.startsWith(KALSHI_ID_PREFIX) || !open(m) ? undefined : polySpread(m, spread); return x ? [[m, x] as const] : []; }));
    const offs = [...poly.values()].flatMap((x) => x.off ?? []), most = offs.some((o) => o <= 0.5) ? 0.5 : offs.length ? Infinity : -1;   // -1: only lines where the team is on the other end
    // "chiefs -12.5" with no such spread open listed the Chiefs to score 13 or more: another bet with the same number in it. The nearest spreads then (nearLines)
    if (!exact.size && !poly.size) return (m) => (!m.id.startsWith(KALSHI_ID_PREFIX) && /\bO\/U \d/.test(m.question) ? null : undefined);
    return (m) => {
      if (exact.has(m)) return m.sides[spread.gives ? 0 : 1];
      const x = poly.get(m);
      return x && (exact.size ? x.off === 0 : most < 0 || (x.off !== undefined && x.off <= most)) ? m.sides[x.side] : null;
    };
  }
  const score = scoreTyped(typed, words, found, open);
  if (score) return (m) => (score.has(m) ? m.sides[0] : m.id.startsWith(KALSHI_ID_PREFIX) ? undefined : null);
  // "btts arsenal" listed "at least one team not to score" (Jan 1)
  if (BTTS.test(typed)) { const n = /\b(?:no|not)\b/i.test(typed) ? 1 : 0; return (m) => (/\bboth teams to score\b/i.test(m.question) && /^yes$/i.test(m.sides[0]!.outcome) ? m.sides[n] : undefined); }
  const part = partWinner(typed, asks);
  if (part && found.some((m) => !m.id.startsWith(KALSHI_ID_PREFIX) && open(m) && part(m) !== null)) return (m) => {
    const n = m.id.startsWith(KALSHI_ID_PREFIX) ? "best" : part(m);
    return n === null ? null : n === "best" ? undefined : m.sides[n];
  };
  const no = ASKS_NOT.test(typed), wins = !no && TO_WIN.test(typed);
  const other = (m: StoreMarket): Side | undefined => (!m.id.startsWith(KALSHI_ID_PREFIX) ? undefined : no ? m.sides[1] : wins && isNamedAnswer(m.kalshi_ticker ?? "", m.sides[0]!.outcome) ? m.sides[0] : undefined);
  // "bulls win" led with "Not Chicago", and "bulls lose" had the Bulls to win as well
  const who = winnerAsked(typed, read);
  if (who && !who.cover) {
    const is = new Map(found.filter((m) => m.id.startsWith(KALSHI_ID_PREFIX) && kalshiSearchRank(m) === 2).map((m) => [m, winnerIs(m, m.sides[0]!.outcome, who)]));
    const all = [...is.values()], kalshi = all.includes(true) && !all.includes("unclear");
    // Polymarket's: "ravens moneyline" was the Bengals, "lakers lose" the Lakers to win, and "arsenal win" began with nine spreads (Dec 31). There only
    // the bets on who wins are listed, when there is one
    const poly = new Map(found.flatMap((m) => { const s = m.id.startsWith(KALSHI_ID_PREFIX) || !open(m) ? undefined : polyWinner(m, who); return s === undefined ? [] : [[m, s] as const]; }));
    const won = [...poly.values()].some((s) => s !== null);
    if (kalshi || won) return (m) => {
      if (!m.id.startsWith(KALSHI_ID_PREFIX)) { const s = poly.get(m); return won ? (s === undefined || s === null ? null : m.sides[s]) : undefined; }
      if (!kalshi) return other(m);
      return is.has(m) ? (is.get(m) ? m.sides[who.not ? 1 : 0] : null) : who.not && who.lose ? undefined : who.lose ? m.sides[1] : other(m);
    };
  }
  // "ravens to cover", "ravens spread": the Bengals were on top, the likelier side (Jan 1)
  if (who?.cover || (asks.marketTypes?.length === 1 && asks.marketTypes[0] === "spreads")) {
    const named = who?.cover ? who.named : wordsOf(words), part = !!asks.periods;
    const poly = new Map(found.flatMap((m) => { const s = m.id.startsWith(KALSHI_ID_PREFIX) || !open(m) ? undefined : polyCover(m, named, part); return s === undefined ? [] : [[m, s] as const]; }));
    if ([...poly.values()].some((s) => s !== null)) return (m) => { const s = poly.get(m); return s === undefined ? (m.id.startsWith(KALSHI_ID_PREFIX) ? other(m) : undefined) : s === null ? null : m.sides[who?.not ? 1 - s : s]!; };
  }
  const line = lineSide(typed, words, read);
  // "arsenal draw" listed "Arsenal or Brentford to win" (Dec 31). "Win or draw" is a team not losing, and "draw no bet" another bet
  if (/\b(?:draw|tie)s?\b/i.test(typed) && !/\b(?:or|no|not|win|bet)\b/i.test(typed)) return (m) => (isDraw(m) ? (open(m) ? m.sides[0] : null) : line?.(m));   // hardly traded, "the game to end in a tie" cost 75% and came first
  const scores = TOUCHDOWN.test(typed) ? (NOT.test(typed) ? 1 : 0) : undefined;
  if (scores === undefined) return no || wins ? (m) => line?.(m) ?? other(m) : line;
  return (m) => (SCORES_ONE.test(m.question) && !/^(?:over|under)\b|\d\+/i.test(m.sides[0]!.outcome) ? m.sides[scores] : line?.(m));
}

/** Kalshi's "Tie", or Polymarket's "Will Arsenal vs. Brentford end in a draw?": its Yes is the draw. */
const isDraw = (m: StoreMarket): boolean => /^(?:tie|draw)$/i.test(m.sides[0]!.outcome) || (/\bend in a draw\b|^exact margin: tie$|\bdraw at halftime\b/i.test(m.question) && /^yes$/i.test(m.sides[0]!.outcome));

/** "btc 60k", "bitcoin $60,000", "bitcoin 60000". */
const AMOUNT = /(?:^|\s)\$?(\d{1,3}(?:,\d{3})+|\d{4,}|\d+(?:\.\d+)?k\b)/gi, PRICES = /\$(\d[\d,]*(?:\.\d+)?k?)/gi;
const amountsIn = (text: string, form: RegExp): number[] => [...text.matchAll(form)].map((x) => Number(x[1]!.replace(/[,k]/gi, "")) * (/k$/i.test(x[1]!) ? 1000 : 1));
/** An amount with no "over" or "under" is the bet on getting there. Its No at 99% pays too little to list and its Yes is under the list's usual 40%, so
 *  "btc 60k" found nothing with seven such bets open (Jan 1). */
const reaches = (m: StoreMarket, amounts: readonly number[]): Side | undefined =>
  /^yes$/i.test(m.sides[0]!.outcome) && !/\bbetween\b/i.test(m.question) && amountsIn(m.question, PRICES).some((n) => amounts.includes(n)) ? m.sides[0] : undefined;

/** "over 47.5", "15+": the side of a line. */
function lineSide(typed: string, words: string, read: (s: string) => ParsedQuery): ((m: StoreMarket) => Side | undefined) | undefined {
  // the parser drops "over" before an amount, and before an economy number ("inflation over 3.2%" listed "3.2% or below", Dec 30): there it is still in the
  // words' own piece of the search. "over 60%" is a win chance, so not one of the words
  const said = read(typed).chips.filter((c) => c.kind === "text").map((c) => c.raw);
  const way = [words, ...(typed.match(MONEY_WAY) ?? []), ...said].join(" "), under = UNDER.test(way), over = OVER.test(way);
  if (under && over) return undefined;   // "over under"
  // "tre jones 15+", "tre jones 15 points": his 15+
  const numbers = under || over ? null : new Set(words.match(/\b\d{1,3}\b/g));
  const amounts = numbers ? amountsIn(typed, AMOUNT) : [];
  if (numbers && !numbers.size && !amounts.length) return undefined;
  return (m) => {
    if (!m.id.startsWith(KALSHI_ID_PREFIX)) return numbers ? (amounts.length ? reaches(m, amounts) : undefined) : polySide(m, under);   // "under 47.5" listed "48 or more points" (Dec 31)
    const label = m.sides[0]!.outcome;
    if (numbers) { const n = /: (\d{1,3})\+$/.exec(label); return n && numbers.has(n[1]!) ? m.sides[0] : undefined; }
    return YES_OVER.test(label) ? m.sides[under ? 1 : 0] : YES_UNDER.test(label) ? m.sides[under ? 0 : 1] : undefined;
  };
}
