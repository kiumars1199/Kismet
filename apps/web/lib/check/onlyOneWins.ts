import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { numbersApart } from "./numbersApart";

/** A question only one answer of can come true: who wins a game (KXNFLGAME, a tennis match, a fight), a title or a prize ("Pro Football Champion", "MVP
 *  Winner?", "2027 The Masters Champion"), a party's nominee, what the Fed decides or the top show on Netflix. Not "Division winners", the total of a game or a price at 5 pm, where two bets can both win; nor a prize
 *  that people share, nor two numbers about a winner ("How many wins will the champion have?": 12 or more and 13 or more). */
const GAME = /^kalshi:KX[A-Z0-9]*(?:GAME|MATCH|FIGHT)-/i, ONE = /\b(?:winner|champion|presidential nominee)\b|^who will win\b|^fed decision in\b|^top (?:\S+ )?netflix (?:show|movie)\b/i, SHARED = /\b(?:nobel|traitors|love island)\b/i, NUMBER = /-[TB]?\d+(?:\.\d+)?$/i;

type Leg = { marketId: string; side: 0 | 1; event: string; outcome?: string };
/** The question: the bet's ticker without its answer. Not the leg's eventId, which for a game is shared with its spread and total. */
const questionOf = (marketId: string) => marketId.replace(/-[^-]*$/, "");

/** A game's winner, or a team to win it by so many points: the league, the game, the team ("KXNFLSPREAD-26DEC27COLHOU-HOU3" is Houston). Whole games only: a
 *  team can win the first half and lose, and a tennis player can win more games and lose the match (KXATPMATCH, so not here). */
const WINS = /^kalshi:KX([A-Z0-9]*?)(GAME|SPREAD)-([^-]+)-([A-Z]+)[\d.]*$/i, PART = /(?:\d[HQP]|F5|TEAM)$/i;

/** The event of a game these legs ask two teams to win: "Dallas to win" with "New York to win by more than 5", the same with Dallas not to win and
 *  Dallas by more than 5, or both teams by so many. */
function twoSides(legs: readonly Leg[]): string | null {
  const wins = new Map<string, string>(), byPoints = new Set<string>(), not = new Set<string>();
  for (const l of legs) {
    const [, league, kind, game, team] = WINS.exec(l.marketId) ?? [];
    if (!team || PART.test(league!) || team.toUpperCase() === "TIE") continue;
    const g = `${league}-${game}`.toUpperCase(), t = `${g}-${team}`.toUpperCase(), spread = kind!.toUpperCase() === "SPREAD";
    if (l.side === 0) {
      if (not.has(t) && spread) return l.event;
      const other = wins.get(g);
      if (other !== undefined && other !== t) return l.event;
      wins.set(g, t);
      if (spread) byPoints.add(t);
    } else if (!spread) {
      if (byPoints.has(t)) return l.event;
      not.add(t);
    }
  }
  return null;
}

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
  return twoSides(legs) ?? numbersApart(legs);
}
