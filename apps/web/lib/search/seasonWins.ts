// On its own (Jan 2): lib/search/parse.ts goes to the browser, and lib/search/spelling.ts holds patterns iPhones before iOS 16.4 can't read (e2e/older-iphones.spec.ts).
/** A team's wins in a season: "chiefs win total", "chiefs season wins". */
export const SEASON_WINS = /\bhow many wins(?: (?:will|do|does|for))?\b|\b(?:season )?win totals?\b|\b(?:total|(?:regular )?season) wins\b|\bwins (?:this|in the) season\b/gi;
