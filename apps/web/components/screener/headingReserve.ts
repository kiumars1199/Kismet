// Today's heading block on Free reserves the height of its tallest answer ("No open bets in Golf right now" with its two ways out), so the
// range tabs and sport chips under it don't move when that answer lands (CLS). But it reserved it on EVERY sport: tapping NBA pushed the
// tabs and the chips themselves down about 150 px under the finger and left that much blank space above them, although NBA's answer is
// always the short one (Dec 23, new-visitor walk at 440 px: all 14 sport chips in all 3 ranges).
//
// The page already knows which topics have open bets in this range: the chip row is built from the same counts (the last answer's facets).
// A choice with open bets gets the short heading for sure, so nothing needs reserving for it.
import type { FilterState } from "@/lib/filters/state";

type Facets = { topics: Record<string, number>; categories: Record<string, number> } | undefined;

/** Does the sport / topic choice in `state` have an open bet, by the counts the chip row shows? False when there is no choice, or no counts yet.
 *  `saved`: the user's saved topics ("Your topics", when the URL names none). */
export function choiceHasBets(state: Pick<FilterState, "topics" | "categories" | "favorites_only">, facets: Facets, saved: readonly string[] = []): boolean {
  if (!facets) return false;
  const ids = [...(state.topics?.length ? state.topics : state.favorites_only ? saved : []), ...(state.categories ?? [])];
  return ids.some((id) => (facets.topics[id] ?? facets.categories[id] ?? 0) > 0);
}

/** Whether the heading keeps the tall answer's height. `needed`: the view can end on the tall answer at all (Free with a sport, a filter or
 *  Polymarket on). `sure`: this choice's answer is the short one. `held`: the block already holds the height in this view; it then keeps it
 *  until the view is plain again, because giving it back when a later answer lands would move the controls with no tap to excuse it. */
export function reserveHeading({ needed, sure, held }: { needed: boolean; sure: boolean; held: boolean }): boolean {
  return needed && (held || !sure);
}
