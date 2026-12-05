// /about with the Kalshi switch on: its live counters and preview cards come from Kalshi, the way the landing's samples do.
// undefined = switch off or no Kalshi data loaded: the page keeps today's Polymarket counters and cards. Server only; no client code.
import type { ApiRow } from "@/lib/api";
import { kalshiSampleRows } from "@/components/landing/Landing";
import { bestBetsQuery } from "@/lib/data/counts";
import { getKalshiHomeStore } from "@/lib/data/kalshi-home";
import { marketsPage } from "@/lib/data/respond";
import { getKalshiIndex, type Store } from "@/lib/data/store";
import { BY_CHANCE } from "@/lib/ice-home";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";

export interface AboutKalshi {
  /** Free-sample Kalshi rows for the preview cards (same bets as the landing); may be empty */
  rows: ApiRow[];
  /** every open Kalshi market we checked (the crawl's index) */
  checked: number;
  /** open Kalshi bets listed: the home list's own count (priced, with the default chance floor) */
  listed: number;
}

/** `store`: the Free view of the scan (the landing's own store). */
export async function aboutKalshi(store: Store): Promise<AboutKalshi | undefined> {
  if (!kalshiDataEnabled()) return undefined;
  try {
    const ks = await getKalshiHomeStore(store);
    const ix = await getKalshiIndex();
    if (!ks || !ix) return undefined;
    const listed = marketsPage(ks, { ...bestBetsQuery({ strict_tier: true, sort: BY_CHANCE, page_size: 1 }), view: "flags", us: false, venue: "all" }).total;
    return { rows: await kalshiSampleRows(store, 3), checked: ix.rows.length, listed };
  } catch {
    return undefined;
  }
}
