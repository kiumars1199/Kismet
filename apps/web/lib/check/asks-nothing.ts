// A search made only of filler words (Dec 24). The word search drops words like "the", "will", "vs" and "win" so that "will the texans
// win" finds the Texans. When nothing else is left ("the", "who will win"), it used to list the first bets of the whole list, as if
// they matched. Its own file (not words.ts, which the page loads): the parser is server-side weight.
import { parse } from "@/lib/search/parse";

/** Nothing to look for: no word left to match and no filter either ("pays 2x" and "tonight" are filters, and still search). */
export const asksNothing = (q: string, cities: string[] = []): boolean => {
  const p = parse(q, { cities });
  return p.text.length === 0 && p.chips.length === 0;
};
