// K2: the detail ("Why this bet?") of one Kalshi bet. Server only. The row comes from the Kalshi bets store, or is built on its own while that store is not (built from the crawl, never sent
// whole to the browser), then re-priced with Kalshi's live quote for that one ticker (liveQuotes: same 10 s cache, one request, 3 s timeout, the
// caller's rate limit). On any failure the crawled price stays and the side's xvenue.at says how old it is ("Kalshi price N min old").
// Switch off (KALSHI_DATA_PERMISSION != true) or no such bet: null, and the route is a 404. Nothing here touches Polymarket.
import { KALSHI_ID_PREFIX, kalshiTickerOf } from "@/lib/kalshiHome";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import type { Market, Side } from "@/lib/types";
import { feeMultOf } from "./kalshi-index";
import { getKalshiBet, kalshiBetMarket, withLiveAsks } from "./kalshi-home";
import { liveQuotes, liveQuotesOn, readAt } from "./kalshi-live";
import { getKalshiIndex, type Store } from "./store";

export const isKalshiId = (id: string): boolean => id.startsWith(KALSHI_ID_PREFIX);

/** The Kalshi bet `id` ("kalshi:<ticker>") at Kalshi's live prices, or null (switch off, unknown or closed bet). `allow` is the rate limit. */
export async function kalshiDetail(store: Store, id: string, allow?: () => Promise<boolean>): Promise<Market | null> {
  if (!isKalshiId(id)) return null;
  const hit = await getKalshiBet(store, id);   // undefined with the switch off: no Kalshi detail exists
  if (!hit) return null;
  const m = hit.market ?? (await startedBet(hit.scanned, id));
  if (!m) return null;
  if (gameStarted(m, Date.now() / 1000)) return m;   // in play: no live quote, no bet (the page says the game has started)
  if (!liveQuotesOn()) return m;
  const t = kalshiTickerOf(m);
  const lq = (await liveQuotes([t], { allow, since: readAt([m]) })).get(t);
  if (!lq) return m;
  const live = withLiveAsks(m, lq.yes, lq.no, lq.at);
  const sized = (s: Side): Side => {
    const size = s.side_index === 0 ? lq.yesSize : lq.noSize;
    return s.xvenue && size !== undefined ? { ...s, xvenue: { ...s.xvenue, size } } : s;
  };
  return { ...live, sides: [sized(live.sides[0]), sized(live.sides[1])], best: sized(live.best) };
}

/** False: Kalshi's open bets could not be read, so "not listed" says nothing about a bet. My list called every saved Kalshi bet Closed, and Alerts
 *  offered to remove its alert (Jan 2). True with the switch off: then none is listed, and that is the answer. */
export async function kalshiListRead(): Promise<boolean> {
  return !kalshiDataEnabled() || !!(await getKalshiIndex())?.rows.length;
}

/** The bet's game has started (its start estimate is at or before `nowS`, unix s). Such a bet is not listed anywhere; its page says so and has no bet button. */
export const gameStarted = (m: Pick<Market, "starts_at">, nowS: number): boolean => m.starts_at != null && m.starts_at <= nowS;

/** A bet the home store left out only because its game started (so a link to it still explains itself), read from the index row. */
async function startedBet(scanned: number, id: string): Promise<Market | null> {
  const ix = await getKalshiIndex();
  const ticker = kalshiTickerOf({ id });
  const t = ix?.rows.find((r) => r[0] === ticker);
  const m = ix && t && kalshiBetMarket(t, new Map(), scanned, undefined, true, feeMultOf(ix, t));
  return m && gameStarted(m, scanned) ? m : null;
}
