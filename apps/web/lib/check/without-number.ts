// "knicks -3.5", "lakers over 230", "bitcoin 92000" when no open bet has that number, "nfl playoffs" when no title says so: the search without it. Shared by Today (lib/data/respond.ts) and
// All bets (lib/data/kalshi-index.ts), asked only when the search as typed found nothing. No data loading here.
import { parse, type ParsedQuery } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import { spreadAsked } from "./spread";
import { totalAsked } from "./total";
import { priceAsked } from "./typed-price";

/** "nfl playoffs", "bills playoffs" in January: a playoff game's title is its two teams, and the bets on who gets there are closed by then, so All bets and Check a
 *  bet found nothing, or college football's champion (Jan 1). The name without it. undefined = no such word, or no name. */
const PLAYOFFS = /\b(?:(?:will|to) )?(?:(?:make|makes|reach|win|miss|in) )?(?:the )?(?:play-?offs?|post-?season)(?: (?:games?|bets|odds|schedule|bracket))?(?=\s|$|[?!.])/gi;
export function withoutPlayoffs(typed: string): string | undefined {
  const left = typed.replace(PLAYOFFS, " "), rest = left.replace(/[?!.]+\s*$/, "").replace(/\s+/g, " ").trim();
  return left !== typed && /[a-z]\S*[a-z]/i.test(rest) ? rest : undefined;
}

/** undefined = no such number was typed, or nothing else was. A small number alone ("game 7", "formula 1") is part of a name. */
export function withoutNumber(typed: string, tz?: string, now?: number): string | undefined {
  const q = plainLines(typed), read = (s: string): ParsedQuery => parse(s, { tz, now });
  const total = totalAsked(q, read), line = spreadAsked(q, read) ?? (total && (total.way || total.n >= 9.5) ? total : undefined) ?? priceAsked(q);
  const rest = line?.rest.replace(/\b(?:over|under|total)\b/gi, " ").replace(/\s+/g, " ").trim();
  return rest && rest !== q && /[a-z]\S*[a-z]/i.test(rest) ? rest : withoutPlayoffs(typed);
}

/** "jokic rebounds", "mahomes interceptions", "haaland to score" with only other bets open on that player: nothing was found, in every search but by the name alone (Jan 2).
 *  The name without what he or they do. undefined = no such words at the end, or nothing else. */
const STAT = /\s+(?:(?:to |will )?(?:score|get|have)s?\s+)?(?:an?\s+)?(?:over|under|most|total|anytime|first|last|passing|rushing|receiving|made)?\s*(?:points?|pts|rebounds?|rebs?|boards|assists?|asts?|blocks?|steals?|turnovers?|threes|3s|3 ?pointers?|yards?|yds|touchdowns?|tds?|interceptions?|ints?|receptions?|catches|completions?|attempts?|carries|sacks?|tackles?|goals?|goal ?scorer|scorer|shots?(?: on target)?|saves|clean sheets?|corners?|cards?|strikeouts?|hits|home runs?|homers?|rbis?|double[ -]doubles?|triple[ -]doubles?|props?|to score|scores?)[?!.]*$/i;
export function withoutStat(typed: string): string | undefined {
  const rest = typed.trim().replace(STAT, "").trim();
  return rest && rest !== typed.trim() && /^[\p{L}\p{M}\s.'’-]{3,}$/u.test(rest) ? rest : undefined;
}
/** Is one of these bets on the player named ("Nikola Jokić: Points O/U 24.5"), or are they all on one player ("sga")? Without it "longest touchdown" would list
 *  every title with "longest". */
export function onPlayer(rows: readonly { market: { question: string } }[], name: string): boolean {
  const words = (x: string) => x.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean), typed = words(name);
  const players = rows.map(({ market: m }) => /^([^:]+): .*(?:O\/U|touchdown|double)/i.exec(m.question)?.[1]);
  return players.some((who) => who && typed.length && typed.every((w) => words(who).includes(w))) || (!!players[0] && players.every((who) => who === players[0]));
}
