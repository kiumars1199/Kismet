// The word search of the header, Check a bet and Add a bet, Polymarket's bets (Dec 31). One bet holds both teams there, and the list offered its likelier side:
// "ravens" and even "ravens to beat bengals" gave "Bengals to beat Ravens", so the bet asked for could not be checked or logged.
// Kalshi's bets already lead with the team typed (kalshi-find.ts). Pure.
import { shortNames, teamCities } from "@/lib/kalshiTeams";
import { fold } from "@/lib/search/spelling";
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

/** `rows` with each bet between two names on the side that `q` names. The one game found also offers its other side, after it. */
export function namedSides<R extends Row>(rows: readonly R[], q: string): R[] {
  if (ELSEWISE.test(q)) return [...rows];
  const typed = words(q), main = rows.filter((r) => r.market.market_type === "moneyline");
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
