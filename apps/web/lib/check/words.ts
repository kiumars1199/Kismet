// What a word search can use (Dec 24). The search route counted characters, so "🏀🏀🏀", "!!!" or "..." passed as two or more and came back
// with the first four bets of the whole list: unrelated bets under a search for nothing.

/** The longest word search the route takes (a pasted link may be longer and is read as a link, not searched). */
export const MAX_WORDS = 120;
export const LONG_WORDS = "That's too long to search. Type a team or a topic.";

/** How many letters and digits are in it, in any alphabet. Emoji, signs and spaces are none. */
export const lettersIn = (q: string): number => (q.match(/[\p{L}\p{N}]/gu) ?? []).length;

/** Enough to look for: at least two letters or digits. */
export const searchable = (q: string): boolean => lettersIn(q) >= 2;
