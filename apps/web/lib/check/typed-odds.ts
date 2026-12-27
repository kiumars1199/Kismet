// Odds typed after a name, the way a sportsbook or Kalshi shows them (Dec 27): "lakers 60", "spurs +150", "celtics -110", "lakers 0.61".
// The word search read each as a word the bet's title must hold, so they found nothing ("No open bets match those words"), while
// "lakers 60%" and "celtics 72c" found the bet. Used only when a search finds nothing: a number a bet does turn on ("nba 55" finds
// "55 or fewer points") is matched first, as typed. No data loading here.
import { searchable } from "@/lib/check/words";

/** American odds ("+150", "-110"), a price in cents ("60", "60c", "61¢") or as a fraction ("0.61", ".61"). Never part of a word or a
 *  longer number: "76ers", "220.5", "2028" and "92,000" stay. */
const ODDS = /(?<![\w.,$])(?:[+\-−–]\d{3,4}|\d{1,2}[c¢]?|0?\.\d{1,2})(?![\w.,%¢])/gu;

/** The search without the odds typed in it. undefined: it holds none, or nothing to search for is left. */
export function withoutOdds(q: string): string | undefined {
  const rest = q.replace(ODDS, " ").replace(/\s+/g, " ").trim();
  return rest !== q.replace(/\s+/g, " ").trim() && searchable(rest) ? rest : undefined;
}
