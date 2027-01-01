// A point spread as people type it ("jmu +6.5", "bengals by 10"), and which Kalshi bet it is. Shared by Check a bet and the Parlay search
// (lib/check/kalshi-find.ts) and All bets (lib/data/kalshi-index.ts), so the three read one the same way. No data loading here.
import { collegeWords } from "@/lib/collegeTeams";
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import { kalshiNicknames, shortNames, teamCities } from "@/lib/kalshiTeams";
import type { ParsedQuery } from "@/lib/search/parse";
import { fold } from "@/lib/search/spelling";
import type { Market } from "@/lib/types";

type KalshiBet = Pick<Market, "kalshi_ticker" | "question">;

/** "jmu +6.5", "bengals -7.5 1st half": a point spread as every sportsbook writes it. American odds have three digits or more. */
export const LINE = /(?:^|\s)([+\-−])\s?(\d{1,2}(?:\.\d)?)(?=\s|$)/;
/** "bengals to win by 10", "colts by 7+": 10 or more is Kalshi's "wins by over 9.5". "by more than 7" is over 7.5. */
const BY = /(?:^|\s)(?:to )?(?:(win|wins|winning|beat|lose|loses|losing) )?by (over |more than |at least )?(\d{1,2}(?:\.\d)?)\+?(?: or more)?(?=\s|$)/i;
/** "bengals beat colts by 8", "bengals over colts by 8": the team before the word wins, not the one next to the number. "vs" says neither. */
const BEATS = /\s(?:(?:to |will )?(?:beats?|beating|defeats?|defeating)|(?:to )?(?:wins?|winning) (?:over|against|vs\.?)|over|against)\s/i, VERSUS = /\s(?:vs?\.?|versus|@|at)\s/i;
/** The spread typed, as a line: the team gives it (it must win by more), or takes it. */
function lineOf(q: string): { at: number; end: number; gives: boolean; n: number; words?: true } | undefined {
  const m = LINE.exec(q);
  if (m) return { at: m.index, end: m.index + m[0].length, gives: m[1] !== "+", n: Number(m[2]) };
  const b = BY.exec(q);
  if (!b || /^los/i.test(b[1] ?? "") || /\b(?:not|won'?t|under|less|fewer)\b/i.test(q)) return undefined;   // to lose by 3 is the other team's bet: left to the words
  const n = Number(b[3]), whole = Number.isInteger(n);
  return { at: b.index, end: b.index + b[0].length, gives: true, words: true, n: whole ? (/over|more than/i.test(b[2] ?? "") ? n + 0.5 : n - 0.5) : n };
}
/** "Michigan St." is typed "michigan state". */
export const wordsOf = (s: string) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1).map((w) => (w === "state" ? "st" : w));
/** The words that mean the team a bet is on (its city, nickname, short name), and those of its whole game. */
export function teamWords(m: KalshiBet, team: string): { own: Set<string>; game: string[]; all: Set<string> } {
  const ticker = m.kalshi_ticker ?? "", [series, , end = ""] = ticker.split("-"), title = m.question.split(":")[0]!, game = wordsOf(title);
  return {
    own: new Set([...wordsOf(team), ...kalshiNicknames(`${series}-X-${end.replace(/\d+$/, "")}`), ...collegeWords(ticker, team)]),
    game, all: new Set([...game, ...kalshiNicknames(ticker), ...collegeWords(ticker, title)]),
  };
}

/** What a typed spread asks for. `near`: the word that names the team; `rest`: the search without the line; `part`: a half or a quarter was named. */
export interface SpreadAsk { gives: boolean; n: number; rest: string; near?: string; part: boolean }
/** undefined = no spread was typed, or not clear by whom. */
export function spreadAsked(q: string, read: (s: string) => ParsedQuery): SpreadAsk | undefined {
  // "colts to cover +7.5": the word adds nothing to the line, and offered the Colts to win by 4 (Dec 28). "won't cover" is the other side: lib/check/winner.ts
  if (/(?:\bnot|n[’']?t)\s+(?:to\s+)?cover/i.test(q)) return undefined;
  if (LINE.test(q)) q = q.replace(/\s(?:to\s+)?cover(?:s|ing)?(?:\s+the(?:\s+spread)?)?(?=\s)/i, "");
  const line = lineOf(q);
  if (!line) return undefined;
  const { gives, n } = line, typedBefore = q.slice(0, line.at), after = q.slice(line.end), beats = gives ? BEATS.exec(typedBefore) : null;
  if (!beats && line.words && VERSUS.test(typedBefore)) return undefined;   // "bengals vs colts by 8": by whom?
  const before = beats ? `${typedBefore.slice(0, beats.index)} ${typedBefore.slice(beats.index + beats[0].length)}` : typedBefore, winner = beats ? typedBefore.slice(0, beats.index) : before;
  const rest = `${before} ${after}`.replace(/\b(?:spread|points?|pts)\b/gi, " ").trim();
  if (!rest) return undefined;
  const names = (s: string) => wordsOf(read(s).text.join(" "));   // short names written out, "spread" and "1st half" left out
  return { gives, n, rest, near: names(winner).at(-1) ?? names(after)[0], part: !!read(rest).periods };
}

/** How far this bet's line is from the one asked for: the team's own bet when it gives the points, the other team's when it takes them (its No is the
 *  bet). `label`: the bet's Yes. undefined = not such a bet; "either" = the word is in both teams' names ("new york"). */
export function spreadOff(m: KalshiBet, label: string, { gives, n, near, part }: SpreadAsk): number | "either" | undefined {
  const by = /^(.+?) wins? by (?:over|more than) (\d+(?:\.\d+)?)/i.exec(label);
  if (!by || near === undefined || !kalshiBetTypes(m).includes("spreads") || (!part && kalshiSearchRank(m) !== 1)) return undefined;
  const { own, game, all } = teamWords(m, by[1]!), typed = own.has(near);
  if (typed && game.filter((w) => w === near).length > 1) return "either";
  // the other team's words are the game's that aren't this one's
  return (gives ? typed : !typed && all.has(near)) ? Math.abs(Number(by[2]) - n) : undefined;
}

/** The words that mean a team as Polymarket writes it: "Ravens", "ravens", "baltimore". */
export const polyTeam = (niche: string, team: string): Set<string> => new Set(wordsOf([team, ...shortNames(team), ...teamCities(niche, team)].join(" ")));

/** The same for Polymarket's "Spread: Ravens (-3.5)", whose sides are the two teams: how far its line is from the one asked for on the side of the team typed.
 *  `off` undefined = that team is on the other end of this line ("ravens +3" and a bet where the Ravens give the points). undefined = not such a bet,
 *  or not clear which team ("ravens -3.5" listed "Bengals to win, or lose by 3", Dec 31). */
export function polySpread(m: Pick<Market, "question" | "niche" | "sides">, { gives, n, near, part }: SpreadAsk): { side: 0 | 1; off?: number } | undefined {
  const line = /^(.*?)\bSpread: .+ \(-(\d+(?:\.\d+)?)\)$/.exec(m.question);
  if (!line || near === undefined || (!part && line[1])) return undefined;
  const [a, b] = m.sides.map((s) => polyTeam(m.niche, s.outcome).has(near));
  if (a === b) return undefined;
  const side = a ? 0 : 1;
  return (side === 0) === gives ? { side, off: Math.abs(Number(line[2]) - n) } : { side };
}

/** "ravens cover", "ravens spread": the Ravens' side of their game's spreads, whatever the line. `named`: the words typed for the team. null = another kind of bet,
 *  a half's or a quarter's unless one was named, or another team's; undefined = the words name both teams. */
export function polyCover(m: Pick<Market, "question" | "niche" | "sides">, named: readonly string[], part: boolean): 0 | 1 | null | undefined {
  const line = /^(.*?)\bSpread: .+ \(-\d+(?:\.\d+)?\)$/.exec(m.question);
  if (!line || (!part && line[1])) return null;
  const [a, b] = m.sides.map((s) => polyTeam(m.niche, s.outcome)) as [Set<string>, Set<string>], first = named.some((w) => a.has(w) && !b.has(w)), second = named.some((w) => b.has(w) && !a.has(w));
  return first && second ? undefined : first ? 0 : second ? 1 : null;
}
