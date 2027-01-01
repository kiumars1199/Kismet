// A team to win as people type it ("lakers over celtics", "will the colts win"), and whose bet it is. Shared by Check a bet and the Parlay search
// (lib/check/kalshi-find.ts) and All bets (lib/data/kalshi-index.ts). No data loading here.
import { kalshiSearchRank } from "@/lib/kalshiGame";
import type { ParsedQuery } from "@/lib/search/parse";
import type { Market } from "@/lib/types";
import { polyTeam, teamWords, wordsOf } from "./spread";

const WHO = new RegExp(String.raw`^(.+?)\s+(?:(?<safe>(?:to\s+)?(?:wins?\s+)?or\s+(?:to\s+)?(?:draws?|ties?)|double\s+chance|(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t)\s+(?:to\s+)?lose(?:\s+(?:to|against))?)|(?<not>(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t)\s+(?:to\s+)?(?:win|beat))|(?<beat>(?:to\s+)?(?:beats?|beating|defeats?|defeating|upsets?|upsetting|wins?\s+(?:over|against))|over)|(?<lose>(?:to\s+)?(?:loses?|losing)(?:\s+(?:to|against))?)|(?<cover>(?:(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t|can[’']?t)\s+)?(?:to\s+)?covers?(?:\s+the\s+spread)?)|(?<win>(?:to\s+)?(?:wins?|winning)(?:\s+outright)?|outright|ml|m/l|money\s?line))(?:\s+(.*))?$`, "i");

/** The side said first ("against the bengals", "fade the bengals", "bet on the colts") or last, as Kalshi's own buttons ("colts yes", "bengals no"),
 *  written the way WHO reads it. Each led with the likelier team, so "against the bengals" offered the Bengals to win (Dec 28). A bet against a team is
 *  No on it: in soccer that wins on a draw too. */
const AGAINST = /^(?:(?:bet(?:ting)?|going|go)\s+)?against\s+(.+)$|^fad(?:e|ing)\s+(.+)$|^(.+)\s+no$|^not\s+(?!to\b|a\b)(.+)$/i, FOR = /^(?:bet(?:ting)?(?:\s+on)?|take|taking|pick|back(?:ing)?)\s+(.+)$|^(.+)\s+yes$/i;
const plainSide = (q: string): string => {
  if (WHO.test(q)) return q;
  const no = AGAINST.exec(q), yes = no ? null : FOR.exec(q);
  return no ? `${no[1] ?? no[2] ?? no[3] ?? no[4]} won't win` : yes ? `${yes[1] ?? yes[2]} win` : q;
};

/** Polymarket's bet on who wins a half or a quarter: "Chiefs vs. Chargers: 1Q Moneyline". */
export const PART_WINNER = /: [1-4][QH] Moneyline$/;
const PART_WORDS = /\b(?:wins?|winning|winner|ml|m\/l|money\s?line|leads?|leading|ahead)\b/i, PART_LOSES = /\b(?:los(?:e|es|ing)|trail(?:s|ing)?|behind|not|won[’']?t)\b/i;
/** "chiefs win first quarter" listed them to win it by 7 or more, and "chiefs 1st half winner" said there was no such bet, with that bet open (Jan 1).
 *  The side of the team named; "best" = no team of this bet is named, or both are. null = another kind of bet; undefined = not such a search. */
export function partWinner(q: string, p: ParsedQuery): ((m: Pick<Market, "question" | "niche" | "sides">) => 0 | 1 | "best" | null) | undefined {
  const lose = PART_LOSES.test(q);
  if (!p.periods || /\d\s*(?:points?|pts)|[+-]\d|\b(?:by|over|under|cover)\b/i.test(q) || !(lose || PART_WORDS.test(q))) return undefined;
  const named = wordsOf(p.text.join(" "));
  return (m) => {
    if (!PART_WINNER.test(m.question)) return null;
    const [a, b] = m.sides.map((s) => named.some((w) => polyTeam(m.niche, s.outcome).has(w))) as [boolean, boolean];
    return a === b ? "best" : a !== lose ? 0 : 1;
  };
}

/** What such a search asks for. `named`: the words before the verb; `near`: the last of them; `rest`: the search without the verb. */
export interface WinnerAsk { named: string[]; near: string; not: boolean; lose: boolean; cover: boolean; rest: string }
/** undefined = no such words, or something else after them ("colts win super bowl").
 *  "chelsea or draw", "won't lose", "double chance" found nothing: Kalshi sells that as No on the other team's win (Dec 27). */
export function winnerAsked(q: string, read: (s: string) => ParsedQuery): WinnerAsk | undefined {
  const m = WHO.exec(plainSide(q.replace(/[?!.]+$/, "").trim()));
  if (!m) return undefined;
  const { safe, beat, cover } = m.groups!, not = safe ?? m.groups!.not ?? /^(?:will not|won|not|doesn|don|can)/i.exec(cover ?? "")?.[0], lose = safe ?? m.groups!.lose, after = read(m[8] ?? ""), named = wordsOf(read(m[1]!).text.join(" ")), near = named.at(-1);
  if (!near || after.periods || (after.text.length > 0) !== !!beat && !(lose || not) && !/upset/i.test(beat ?? "")) return undefined;   // "colts upset" names no one after it, and offered the favorite (Dec 28)
  return { named, near, not: !!not, lose: !!lose, cover: !!cover, rest: `${m[1]} ${m[8] ?? ""}` };
}

/** Is this the bet meant? `label`: the bet's Yes. "unclear" = the words before the verb name both teams ("bengals colts ml", "new york win"). */
export function winnerIs(m: Pick<Market, "kalshi_ticker" | "question">, label: string, { named, near, lose, cover }: WinnerAsk): boolean | "unclear" {
  const team = cover ? /^(.+?) wins? by /i.exec(label)?.[1] : label;
  if (!team || kalshiSearchRank(m) !== (cover ? 1 : 2) || /^(?:tie|draw)$/i.test(team)) return false;
  const { own, game, all } = teamWords(m, team), on = own.has(near);
  if (!on && !all.has(near)) return false;
  const both = (w: string) => game.filter((x) => x === w).length > 1;
  if (both(near)) return "unclear";
  if (named.some((w) => own.has(w) && !both(w)) && named.some((w) => all.has(w) && !own.has(w) && !both(w))) return "unclear";
  return on !== lose;
}

/** The same on Polymarket, where a game is one bet on two teams ("Lakers vs. Pelicans") or, in soccer, a Yes for each ("Will Arsenal FC win on 2027-01-02?").
 *  The side asked for; null = the game's other bet; undefined = not a bet on who wins that team's game, or the words name both teams. */
export function polyWinner(m: Pick<Market, "question" | "event" | "niche" | "market_type" | "sides">, { named, near, lose, not, cover }: WinnerAsk): 0 | 1 | null | undefined {
  if (cover || m.market_type !== "moneyline") return undefined;
  const [first, second] = m.sides.map((s) => s.outcome) as [string, string], one = /^Will (.+) win on \d{4}-\d\d-\d\d\?$/.exec(m.question)?.[1];
  const teams = one ? m.event.replace(/ - .*$/, "").split(/ vs\.? /) : m.question.endsWith(second) && / vs\.? /.test(m.question) ? [first, second] : [];
  if (teams.length !== 2) return undefined;
  const [a, b] = teams.map((t) => polyTeam(m.niche, t)) as [Set<string>, Set<string>];
  if (a.has(near) === b.has(near) || (named.some((w) => a.has(w) && !b.has(w)) && named.some((w) => b.has(w) && !a.has(w)))) return undefined;
  const typed = a.has(near) ? 0 : 1;
  if (one) return (teams[typed] === one) !== lose ? (not ? 1 : 0) : null;
  return lose === not ? typed : typed === 0 ? 1 : 0;
}
