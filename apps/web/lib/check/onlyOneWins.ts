import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";

/** A question only one answer of can come true: who wins a game (KXNFLGAME, a tennis match, a fight), a title or a prize ("Pro Football Champion", "MVP
 *  Winner?", "2027 The Masters Champion"). Not "Division winners", the total of a game or a price at 5 pm, where two bets can both win; nor a prize
 *  that people share, nor two numbers about a winner ("How many wins will the champion have?": 12 or more and 13 or more). */
const GAME = /^kalshi:KX[A-Z0-9]*(?:GAME|MATCH|FIGHT)-/i, ONE = /\b(?:winner|champion)\b|^who will win\b/i, SHARED = /\b(?:nobel|traitors|love island)\b/i, NUMBER = /-[TB]?\d+(?:\.\d+)?$/i;

type Leg = { marketId: string; side: 0 | 1; event: string };
/** The question: the bet's ticker without its answer. Not the leg's eventId, which for a game is shared with its spread and total. */
const questionOf = (marketId: string) => marketId.replace(/-[^-]*$/, "");

/** The event two of these legs say has two different winners, else null. "Pro Football Champion: San Francisco" with "...: Buffalo" was shown at a 6%
 *  chance and "$10 pays $155" (Dec 30), and it could only lose. */
export function twoWinners(legs: readonly Leg[]): string | null {
  const yes = new Map<string, string>();
  for (const l of legs) {
    if (l.side !== 0 || !l.marketId.startsWith(KALSHI_ID_PREFIX) || !(GAME.test(l.marketId) || (ONE.test(l.event) && !SHARED.test(l.event) && !NUMBER.test(l.marketId)))) continue;
    const q = questionOf(l.marketId), other = yes.get(q);
    if (other !== undefined && other !== l.marketId) return l.event;
    yes.set(q, l.marketId);
  }
  return null;
}
