/** The bet searches list this many at most (MAX_HITS in kalshi-find.ts, which a page doesn't load). A full list may leave bets out: "super bowl" showed
 *  4 of 18 teams on Check a bet, a new alert, My list and My bets, and nothing said so (Dec 30). */
export const FULL_LIST = 4;
export const moreHits = (shown: number): string | null => (shown >= FULL_LIST ? "Not here? Add a name to your search, like a team or player." : null);
