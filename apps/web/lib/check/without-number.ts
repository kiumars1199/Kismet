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
