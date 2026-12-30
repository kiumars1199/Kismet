// The side of a Kalshi bet a typed line or winner asks for, on Today. The list shows each bet's likelier side, so "tre jones over 14.5" gave "Not Tre Jones: 15+"
// and "lakers -5.5" gave "Not Los Angeles Lakers wins by over 5.5" (Dec 29). Check a bet and All bets have the same rules in lib/check/.
import { spreadAsked, spreadOff } from "@/lib/check/spread";
import { winnerAsked, winnerIs } from "@/lib/check/winner";
import { kalshiSearchRank } from "@/lib/kalshiGame";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { MONEY_WAY, type ParsedQuery } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import type { Side, StoreMarket } from "@/lib/types";

const UNDER = /\b(?:under|below|fewer|less|at most)\b|\bu ?\d/i, OVER = /\b(?:over|above|more|at least)\b|\bo ?\d/i;
/** A bet's Yes, by its label: "Over 229.5 points", "Tre Jones: 15+", "$92,000 or above"; "40° or below". Not a spread's "wins by over 5.5". */
const YES_OVER = /^(?!.*\bwins? by\b).*(?:\bover \$?\d|\d\+|\bor (?:above|more)\b|\babove \$?\d)/i, YES_UNDER = /\bor (?:below|less|fewer)\b|\b(?:under|below) \$?\d/i;

export type SideTyped = typeof sideTyped;
/** Picks the side for each bet: a side, null = the opposite of the spread or the winner typed, so not listed, undefined = the words don't say.
 *  `words`: what the parser left as words, so "under 2x" and "over 60%" are not read as lines. `open`: whether a bet can be listed at all. */
export function sideTyped(typed: string, words: string, found: readonly StoreMarket[], read: (s: string) => ParsedQuery, open: (m: StoreMarket) => boolean): ((m: StoreMarket) => Side | null | undefined) | undefined {
  const spread = spreadAsked(plainLines(typed), read);
  if (spread) {
    const exact = new Set(found.filter((m) => m.id.startsWith(KALSHI_ID_PREFIX) && open(m) && spreadOff(m, m.sides[0]!.outcome, spread) === 0));
    return exact.size ? (m) => (exact.has(m) ? m.sides[spread.gives ? 0 : 1] : null) : undefined;
  }
  // "bulls win" led with "Not Chicago", and "bulls lose" had the Bulls to win as well
  const who = winnerAsked(typed, read);
  if (who && !who.cover) {
    const is = new Map(found.filter((m) => m.id.startsWith(KALSHI_ID_PREFIX) && kalshiSearchRank(m) === 2).map((m) => [m, winnerIs(m, m.sides[0]!.outcome, who)]));
    const all = [...is.values()];
    if (all.includes(true) && !all.includes("unclear")) return (m) => (is.has(m) ? (is.get(m) ? m.sides[who.not ? 1 : 0] : null) : undefined);
  }
  // the parser drops "over" before an amount, and before an economy number ("inflation over 3.2%" listed "3.2% or below", Dec 30): there it is still in the
  // words' own piece of the search. "over 60%" is a win chance, so not one of the words
  const said = read(typed).chips.filter((c) => c.kind === "text").map((c) => c.raw);
  const way = [words, ...(typed.match(MONEY_WAY) ?? []), ...said].join(" "), under = UNDER.test(way), over = OVER.test(way);
  if (under && over) return undefined;   // "over under"
  // "tre jones 15+", "tre jones 15 points": his 15+
  const numbers = under || over ? null : new Set(words.match(/\b\d{1,3}\b/g));
  if (numbers && !numbers.size) return undefined;
  return (m) => {
    if (!m.id.startsWith(KALSHI_ID_PREFIX)) return undefined;
    const label = m.sides[0]!.outcome;
    if (numbers) { const n = /: (\d{1,3})\+$/.exec(label); return n && numbers.has(n[1]!) ? m.sides[0] : undefined; }
    return YES_OVER.test(label) ? m.sides[under ? 1 : 0] : YES_UNDER.test(label) ? m.sides[under ? 0 : 1] : undefined;
  };
}
