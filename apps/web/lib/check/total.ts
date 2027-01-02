// A total or a player's number as people type it ("blazers wizards over 224.5", "mahomes 260 yards"), and which Kalshi bet is nearest to it. Shared by
// Check a bet and the Parlay search (lib/check/kalshi-find.ts) and All bets (lib/data/kalshi-index.ts). No data loading here.
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import type { ParsedQuery } from "@/lib/search/parse";
import type { Market } from "@/lib/types";
import { teamWords, wordsOf } from "./spread";

const NUMBER = /(?:^|\s)(?:(over|under|o|u)\s?)?(\d{1,3}(?:\.\d)?)(\+| or more)?(?=\s|$)/gi;

/** What a typed number asks for. `n`: the line; `way`: over, under, or not said; `rest`: the search without the number; `typed`: the names in it. */
export interface TotalAsk { n: number; way: "o" | "u" | ""; rest: string; typed: string[]; read: ParsedQuery; /** only a league: its games' own totals */ league?: true }
/** undefined = no number, more than one, or neither a name nor a league. */
export function totalAsked(q: string, read: (s: string) => ParsedQuery): TotalAsk | undefined {
  const found = [...q.matchAll(NUMBER)], m = found[0];
  if (!m || found.length > 1) return undefined;
  const way = (m[1]?.toLowerCase()[0] ?? (/\bunder\b/i.test(q) ? "u" : /\bover\b/i.test(q) ? "o" : "")) as TotalAsk["way"], x = Number(m[2]);
  // "over 225" is 226 and up, "25 points" and "25+" are 25 and up, "under 225" is 224 and down
  const n = Number.isInteger(x) ? (way === "o" && !m[3] ? x + 0.5 : x - 0.5) : x;
  const rest = `${q.slice(0, m.index)} ${way === "o" ? "over" : way === "u" ? "under" : ""} ${q.slice(m.index + m[0].length)}`.replace(/\b(over|under)\b(?=.*\b\1\b)/gi, " ");
  const p = read(rest), typed = namesIn(p);
  if (typed.length) return { n, way, rest, typed, read: p };
  // "nfl over 45.5" (Jan 2): found only when Kalshi had that very number in some game, and nothing in Check a bet or the parlay builder when it had 44.5 and 47.5
  const league = (way || p.marketTypes?.includes("totals")) && p.topics?.length && p.topics.every((t) => t.startsWith("sports.")) && !p.periods;
  return league ? { n, way, rest: /\btotals?\b/i.test(rest) ? rest : `${rest} total`, typed, read: p, league } : undefined;
}
/** The names in a search, without its "over" or "under". */
export const namesIn = (p: ParsedQuery) => wordsOf(p.text.join(" ")).filter((w) => w !== "over" && w !== "under");

/** "chiefs broncos over", "chiefs broncos o/u", "chiefs total": the total, with no line named. */
const JUST_TOTAL = /^(?:over\s*[/ -]?\s*under|o\s?\/\s?u)\s+|\s+(?:over\s*[/ -]?\s*under|o\s?\/\s?u|overs?|unders?|totals?)$/i;
/** The names such a search has. undefined = it isn't one, or it names nobody or another kind of bet. */
export function justTotal(q: string, read: (s: string) => ParsedQuery): string | undefined {
  const plain = q.replace(/[?!.]+$/, "").trim(), rest = plain.replace(JUST_TOTAL, "").trim();
  if (rest === plain) return undefined;
  const p = read(rest);
  return namesIn(p).length && !p.marketTypes ? rest : undefined;
}

/** How far this bet's line is from the one asked for. `label`: the bet's Yes. undefined = not a total or a player's number, or too far off. */
export function totalOff(m: Pick<Market, "kalshi_ticker" | "question">, label: string, { n, typed }: Pick<TotalAsk, "n" | "typed">): number | undefined {
  const line = /^(.*?)\b(?:over (\d+(?:\.\d+)?)|(\d+)\+)/i.exec(label);
  if (!line || /\bwins? by\b/i.test(label)) return undefined;
  const off = Math.abs((line[2] ? Number(line[2]) : Number(line[3]) - 0.5) - n);
  if (off > Math.max(3, n * 0.15)) return undefined;
  // one team's total is only for that team: "colts over 23.5" is not the Bengals' 24.5
  if (/: team total$/i.test(m.question)) { const { own } = teamWords(m, line[1]!); if (!typed.some((w) => own.has(w))) return undefined; }
  return off;
}

/** The game's own total before its players' and its parts', then the nearest line. */
export const byTotal = (a: { off: number; total: boolean }, b: { off: number; total: boolean }) => Number(b.total) - Number(a.total) || a.off - b.off;
export const isGameTotal = (m: Pick<Market, "kalshi_ticker" | "question">) => kalshiSearchRank(m) === 1 && kalshiBetTypes(m).includes("totals");
