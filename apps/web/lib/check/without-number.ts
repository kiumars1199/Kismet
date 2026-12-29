// "knicks -3.5", "lakers over 230", "bitcoin 92000" when no open bet has that number: the search without it. Shared by Today (lib/data/respond.ts) and
// All bets (lib/data/kalshi-index.ts), asked only when the search as typed found nothing. No data loading here.
import { parse, type ParsedQuery } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import { spreadAsked } from "./spread";
import { totalAsked } from "./total";
import { priceAsked } from "./typed-price";

/** undefined = no such number was typed, or nothing else was. A small number alone ("game 7", "formula 1") is part of a name. */
export function withoutNumber(typed: string, tz?: string, now?: number): string | undefined {
  const q = plainLines(typed), read = (s: string): ParsedQuery => parse(s, { tz, now });
  const total = totalAsked(q, read), line = spreadAsked(q, read) ?? (total && (total.way || total.n >= 9.5) ? total : undefined) ?? priceAsked(q);
  const rest = line?.rest.replace(/\b(?:over|under|total)\b/gi, " ").replace(/\s+/g, " ").trim();
  return rest && rest !== q && /[a-z]\S*[a-z]/i.test(rest) ? rest : undefined;
}
