import { gameCode } from "@/lib/kalshiGame";

/** One question with a name for each answer (who wins the MVP, the Super Bowl, an election) is found whole: every name fits "nfl mvp" alike, so the list
 *  began with A.J. Brown at 1% and had Brock Purdy at 66% in sixth place (Dec 30). The names keep the places they earned as a group; among them the
 *  likeliest goes first. A ladder of numbers or dates, a game's bets and a Yes/No question are left as they were. */
export const isNamedAnswer = (ticker: string | undefined, answer: string | undefined): boolean =>
  !!ticker && !!answer && !gameCode(ticker.split("-")[1]) && !/\d/.test(answer) && !/^(?:yes|no)$/i.test(answer.trim());

/** The bet's question: its ticker without the answer ("KXNFLMVP-27-BPUR" -> "KXNFLMVP-27"). */
export const questionOf = (ticker: string): string => ticker.replace(/-[^-]*$/, "");

/** `list` with the members of each group (undefined = in none) put in order of `chance`, highest first, in the places that group already held. */
export function likeliestFirst<T>(list: readonly T[], group: (x: T) => string | undefined, chance: (x: T) => number): T[] {
  const places = new Map<string, number[]>();
  for (const [i, x] of list.entries()) {
    const g = group(x);
    if (g !== undefined) (places.get(g) ?? places.set(g, []).get(g)!).push(i);
  }
  const out = [...list];
  for (const at of places.values()) {
    if (at.length < 2) continue;
    const best = at.map((i) => list[i]!).sort((a, b) => chance(b) - chance(a));
    at.forEach((i, k) => { out[i] = best[k]!; });
  }
  return out;
}
