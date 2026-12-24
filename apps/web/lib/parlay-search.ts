// The Parlay page's search (owner, Dec 23: "I can't search, I can just add from the given ones"): one matcher for the list on the page and
// for the server lookup that finds today's games beyond the ones listed (GET /api/parlays/bets).

/** The bets narrowed to what was typed: every word has to be in the bet's title or its sport, in any order and any case ("celtics nba").
 *  Nothing typed: the whole list, the same array. */
export function matchBets<T extends { title: string; sport: string }>(bets: T[], q: string): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return bets;
  return bets.filter((b) => { const hay = `${b.title} ${b.sport}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

/** Fewest characters the server is asked about, and the most bets it answers with. */
export const PARLAY_SEARCH_MIN = 2;
export const PARLAY_SEARCH_MAX = 20;
