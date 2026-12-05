// K2: the detail ("Why this bet?") of one Kalshi bet. Server only. The row is looked up in the Kalshi bets store (built from the crawl, never sent
// whole to the browser), then re-priced with Kalshi's live quote for that one ticker (liveQuotes: same 10 s cache, one request, 3 s timeout, the
// caller's rate limit). On any failure the crawled price stays and the side's xvenue.at says how old it is ("Kalshi price N min old").
// Switch off (KALSHI_DATA_PERMISSION != true) or no such bet: null, and the route is a 404. Nothing here touches Polymarket.
import { KALSHI_ID_PREFIX, kalshiTickerOf } from "@/lib/kalshiHome";
import type { Market } from "@/lib/types";
import { getKalshiHomeStore, withLiveAsks } from "./kalshi-home";
import { liveQuotes, liveQuotesOn } from "./kalshi-live";
import type { Store } from "./store";

export const isKalshiId = (id: string): boolean => id.startsWith(KALSHI_ID_PREFIX);

/** The Kalshi bet `id` ("kalshi:<ticker>") at Kalshi's live prices, or null (switch off, unknown or closed bet). `allow` is the rate limit. */
export async function kalshiDetail(store: Store, id: string, allow?: () => Promise<boolean>): Promise<Market | null> {
  if (!isKalshiId(id)) return null;
  const ks = await getKalshiHomeStore(store);   // undefined with the switch off: no Kalshi detail exists
  const m = ks?.byId.get(id);
  if (!m) return null;
  if (!liveQuotesOn()) return m;
  const t = kalshiTickerOf(m);
  const lq = (await liveQuotes([t], { allow })).get(t);
  return lq ? withLiveAsks(m, lq.yes, lq.no, lq.at) : m;
}
