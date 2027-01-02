// On its own, as lib/search/parse.ts runs in the browser and spelling.ts has patterns that older iPhones can't read.
/** "chiefs win total", "chiefs season wins", "chiefs over 10.5 wins": the bets on a team's wins in a season, not its next game or that game's total (Dec 27). */
export const SEASON_WINS = /\bhow many wins(?: (?:will|do|does|for))?\b|\b(?:season )?win totals?\b|\b(?:total|(?:regular )?season) wins\b|\bwins (?:this|in the) season\b/gi;
