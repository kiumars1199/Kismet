// "Mine" filters (docs/04 § 9). The API has no user context, so favorites_only / watchlisted_only return 0 rows
// server-side. Resolve them in the browser before fetching: fav=1 → topics=<favorite ids>; wl=1 → ids=<saved bets>.
// Jan 1: wl=1 was not sent at all and the saved bets were picked out of each page of fifty, so Today said "268 bets" over three, "0 bets" on the other
// payouts, and a saved bet further down the list was missing.
import type { WatchlistItem } from "@/lib/repo/types";
import { IDS_MAX, type FilterState } from "./state";

/** `saved`: savedKeys() of My list. */
export interface UserFilterCtx { favorites: string[]; saved: string }

/** My list as one text, oldest first: each bet's id and the side saved ("kalshi:KXNBA-27-BOS~1"). Plain text, so a component that reads it is drawn
 *  again only when a bet is saved or removed (usePicked). */
export const savedKeys = (list: readonly Pick<WatchlistItem, "market_id" | "side_index" | "snapshot">[]): string =>
  list.map((w) => {
    const side = w.side_index ?? (w.snapshot as { saved_side?: number } | null)?.saved_side;
    return side === undefined ? w.market_id : `${w.market_id}~${side}`;
  }).join(",");

/** FilterState.ids for savedKeys(): the newest ones; with nothing saved, an id no bet has: an empty list would be read as no filter. */
export const savedIds = (saved: string): string[] => (saved ? saved.split(",").slice(-IDS_MAX) : ["none"]);

export function resolveUserFilters(state: FilterState, ctx: UserFilterCtx): FilterState {
  const out = { ...state, favorites_only: undefined as boolean | undefined, watchlisted_only: undefined };
  // ponytail: an explicit topic filter wins over favorites (no AND of two OR-lists); fine while chips drive both
  if (state.favorites_only && ctx.favorites.length && !state.topics?.length) out.topics = ctx.favorites;
  if (state.watchlisted_only) out.ids = savedIds(ctx.saved);
  if (state.favorites_only && out.topics?.length) out.favorites_only = true;   // only a marker for the server (Free first-screen fallback); t=<ids> filters
  return out;
}
