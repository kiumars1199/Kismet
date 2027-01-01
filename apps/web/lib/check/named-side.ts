// The word search of the header, Check a bet and Add a bet, Polymarket's bets (Dec 31). One bet holds both teams there, and the list offered its likelier side:
// "ravens" and even "ravens to beat bengals" gave "Bengals to beat Ravens", so the bet asked for could not be checked or logged.
// Kalshi's bets already lead with the team typed (kalshi-find.ts). Pure.
import { sideTyped } from "@/lib/filters/sideTyped";
import { kalshiGameRank } from "@/lib/kalshiGame";
import { kalshiNicknames, shortNames, teamCities } from "@/lib/kalshiTeams";
import { fold } from "@/lib/search/spelling";
import type { ParsedQuery } from "@/lib/search/parse";
import type { Side, StoreMarket } from "@/lib/types";

interface Row { market: StoreMarket; side: Side }
const NOT_A_NAME = /^(?:yes|no|over|under|odd|even)\b/i;
/** Words that ask for a side, a line or a payout in another way: the search has read them, and its side stands. */
const ELSEWISE = /\d|\b(?:not|no|won[’']?t|los(?:e|es|ing)|under|over|against|favou?rites?|underdogs?|dogs?|upsets?|long ?shots?|safe|cover)\b/i;
const words = (s: string): string[] => fold(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);

/** Where in `typed` each of the bet's two names is first said; -1 = not said. A word both names share ("new york") says neither. */
function said(typed: string[], m: StoreMarket): [number, number] {
  const [a, b] = m.sides.slice(0, 2).map((s) => words([s.outcome, ...shortNames(s.outcome), ...teamCities(m.niche, s.outcome)].join(" "))) as [string[], string[]];
  const at = (mine: string[], other: string[]) => typed.findIndex((w) => mine.some((n) => n.startsWith(w)) && !other.some((n) => n.startsWith(w)));
  return [at(a, b), at(b, a)];
}

/** Words that turn a Yes into a No, and words that leave it open ("man u to win or draw" is the No of the other team winning). */
const ASKS_NO = /\b(?:not|no|never|won[’']?t|doesn[’']?t|los(?:e|es|ing))\b/i, EITHER = /\bor\b|\b(?:under|over|below|above|fewer|less|more|unders|overs)\b/i;

/** `rows` on the side the words ask for, as Kalshi's bets are (kalshi-find.ts sideAsked). A Yes is the thing happening, which is what people type: "arsenal
 *  draw" gave "Arsenal or Brentford to win", "miami" gave "high outside 74–75°F" and "clippers cavs under" gave "230 or more points" (Dec 31).
 *  A search for a side, a payout or a chance keeps the side that has it; one with no words but a topic or a day ("nfl today") keeps the likelier. */
export function typedSides<R extends Row>(rows: readonly R[], q: string, read: (s: string) => ParsedQuery): R[] {
  const p = read(q);
  if (p.side || p.pays || p.chance || p.price) return [...rows];
  const words = p.text.join(" "), line = sideTyped(q, words, rows.map((r) => r.market), read, () => true);
  const yes = !words || EITHER.test(q) ? undefined : ASKS_NO.test(q) ? 1 : 0;
  return namedSides(rows, q, words).map((r) => {
    const { sides } = r.market, asked = line?.(r.market) ?? (yes !== undefined && /^yes$/i.test(sides[0]!.outcome) ? sides[yes] : undefined);
    return asked && asked.ask !== null ? { ...r, side: asked } : r;
  }).filter((r, i, all) => all.findIndex((x) => x.market === r.market && x.side === r.side) === i);   // a game's two sides, both put on the one typed: "ravens moneyline" said it twice
}

/** Who wins a game. Not a draw, nor "Florentino Perez out as Real Madrid president", which has the same type and led "real madrid" (Jan 1). */
export const winsGame = ({ market: m }: { market: StoreMarket }): boolean => m.market_type === "moneyline" && !/\bdraw\b/i.test(m.question) && (!!m.starts_at || / (?:vs\.?|at|@) /i.test(m.event ?? ""));

/** Among these bets, a game of the team `word` names. "snow boston", "super bowl" and "afc champion" are not two teams typed together: each word found some
 *  bet, so they listed Milwaukee's snow, an esports team called AG Super Play, and AFC Bournemouth (Jan 1). `read`: the word as the search reads it. */
export function teamPlays(rows: readonly Row[], read: ParsedQuery): boolean {
  const typed = words(read.text.join(" ")).filter((w) => !CLUB.test(w));
  return !!typed.length && rows.some((r) => {
    if (!winsGame(r) && kalshiGameRank(r.market) !== 0) return false;   // a Kalshi bet's type is "yes/no"
    const m = r.market, names = words([m.event, ...m.sides.map((s) => s.outcome), ...shortNames(`${m.question} ${m.event}`), ...teamCities(m.niche, `${m.question} ${m.event}`), ...kalshiNicknames(m.kalshi_ticker)].join(" "));   // Kalshi writes "Boston vs Utah": "celtics bucks" found nothing on Today (Jan 1)
    return typed.every((w) => names.some((n) => n.startsWith(w)));
  });
}
/** In many clubs' names, and never one team. */
const CLUB = /^(?:afc|nfc|super)$/;

/** Who wins may be put first: a team or a sport was typed, and no other kind of bet, side, payout, chance or order. */
export const winnersAsked = (p: ParsedQuery): boolean => (!!p.text.length || onlySport(p)) && !p.marketTypes?.length && !p.side && !p.pays && !p.chance && !p.price && !p.sort;

/** A sport or league and nothing else, a day at most: "nfl", "college football", "nba today". */
export const onlySport = (p: ParsedQuery): boolean => !p.text.length && !!p.topics?.length && p.topics.every((t) => t === "sports" || t.startsWith("sports.")) && !p.periods?.length;

/** Who wins the game before its other bets: "man u" began with "to win by 2 or more goals" and had "to beat Brighton" fourth. The rest keep their order. */
export function winnersFirst<R extends Row>(rows: readonly R[], q: string, read: (s: string) => ParsedQuery): R[] {
  const p = read(q);
  // "nfl" began with a touchdown scorer and "college football" with four 1st-half bets (Jan 1)
  if (!winnersAsked(p)) return [...rows];
  return [...rows.filter(winsGame), ...rows.filter((r) => !winsGame(r))];
}

/** `rows` with each bet between two names on the side that `q` names. `read`: its words as the search reads them ("lal" is the Los Angeles Lakers). The one game found also offers its other side, after it. */
export function namedSides<R extends Row>(rows: readonly R[], q: string, read = q): R[] {
  if (ELSEWISE.test(q)) return [...rows];
  const typed = words(read || q), main = rows.filter((r) => r.market.market_type === "moneyline");
  return rows.flatMap((r) => {
    const { sides } = r.market;
    if (sides.length !== 2 || sides.some((s) => NOT_A_NAME.test(s.outcome) || s.ask === null)) return [r];
    const [a, b] = said(typed, r.market);
    if (a < 0 && b < 0) return [r];
    const first = b < 0 || (a >= 0 && a < b) ? 0 : 1;
    if (a >= 0 && b >= 0 && r.market.market_type !== "moneyline") return [r];   // both named, and not who wins the game: the likelier side, as before
    const on = (i: number): R => ({ ...r, side: sides[i]! });
    return main.length === 1 && main[0] === r ? [on(first), on(1 - first)] : [on(first)];
  });
}
