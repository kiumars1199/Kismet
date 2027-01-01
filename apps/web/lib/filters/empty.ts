// What an empty All bets page says, and the one way out it offers. The button must always change something: with no filter on, "Clear filters, keep
// search" did nothing (Dec 24).
import { defaultState, type FilterState } from "./state";
import { serialize } from "./url";

export type EmptyWay = "clear_filters" | "show_long_shots" | "clear_search" | "reset";

/** Anything on that hides bets, besides the words, the page, the order and the long-shot switch? */
export function hasFilters(s: FilterState): boolean {
  const d = defaultState();
  const rest = { ...s, q: d.q, page: d.page, page_size: d.page_size, sort: d.sort, group_by_event: d.group_by_event, win_prob_min: s.win_prob_min === 0 ? d.win_prob_min : s.win_prob_min };
  return serialize(rest).toString() !== "";
}

/** `longShots`: how many bets under a 40% chance match, when known. With none, "Search long shots too" led to a second empty page (Dec 31). */
export function emptyList(s: FilterState, longShots?: number): { title: string; line: string; way: EmptyWay; label?: string } {
  if (!s.q) return { title: "No bets match these filters", line: "Every open bet is hidden by at least one filter. Remove a filter above, or start over.", way: "reset" };
  const title = "No open bets match your search";
  if (hasFilters(s)) return { title, line: `Nothing open matches “${s.q}” with the filters you have on. Clear them to search every open bet.`, way: "clear_filters", label: "Clear filters, keep search" };
  if (s.win_prob_min === undefined && longShots !== 0) return { title, line: `Nothing matches “${s.q}” among bets with a 40% chance or more. Long shots are hidden.`, way: "show_long_shots", label: "Search long shots too" };
  return { title, line: `Nothing open matches “${s.q}”. Try fewer words, or a team, a city or a topic.`, way: "clear_search", label: "Clear search" };
}
