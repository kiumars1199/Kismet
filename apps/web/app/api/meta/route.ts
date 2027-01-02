import type { MetaResponse } from "@/lib/api";
import { getMe } from "@/lib/auth/server";
import { canBeta } from "@/lib/beta";
import { getKalshiIndex, getPolymarketIndex, getStoreFor, keepAlive } from "@/lib/data/store";
import { firstLoadHeader, step } from "@/lib/data/firstLoad";
import { countListed } from "@/lib/data/kalshi-index";
import { countUnpriced } from "@/lib/data/polymarket-index";
import { withStore } from "@/lib/data/respond";
import { settledCount } from "@/lib/data/counts";
import { delayMin } from "@/lib/settings-core";
import { liveBase } from "@/lib/proof";
import { topicsOf } from "@/lib/taxonomy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Tier-aware (AUDIT run 3 fail 1): Free and anon get the delayed scan's meta, matching the rows they are served.
// withStore marks the body private, no-store, Vary: Cookie, so no shared cache mixes tiers.
export async function GET() {
  const asked = performance.now();
  const me = await getMe();
  const { tier } = me;
  const [kIx] = await Promise.all([
    canBeta(me, "kalshi") ? getKalshiIndex() : undefined,   // F3: open Kalshi markets
    getStoreFor(tier).catch(() => undefined),   // started here so a fresh server loads both at once; withStore below reads (and reports) it
  ]);
  // F3 fix: every open Polymarket market, priced or not. A fresh server has to download and parse 35 MB for it, and only counts.polymarket needs
  // it (no page shows it): past a moment the answer goes out with the priced ones, and the file finishes loading for the first search (Dec 25).
  // Only after the two above (Dec 26): started with them, unpacking it held up the very bets the visitor waits for (one processor does it all).
  const pmIx = await soon(getPolymarketIndex());
  return withStore((store) => {
    // The bets All bets lists, not every one read: "1,404 bets open on Kalshi" became "2,766 open on Kalshi" once a topic was picked (Jan 1)
    const kalshi = kIx ? countListed(kIx, process.env.DATA_CLOCK === "scan" ? store.meta.scanned_at : undefined) : 0;
    const topics: Record<string, number> = {};
    for (const m of store.markets) for (const id of topicsOf(m)) topics[id] = (topics[id] ?? 0) + 1;
    const body: MetaResponse = {
      meta: publicMeta(store.meta),
      loaded_at: store.loadedAt,
      counts: { markets: store.markets.length, flags: store.flags.length, events: store.byEvent.size, polymarket: store.markets.length + (pmIx ? countUnpriced(pmIx, store.byId) : 0), polymarket_priced: store.markets.length, kalshi },
      facets: { ...store.facets, topics },
      delay_min: delayMin(tier),
      // QA-A #49/#63: each bet once (lib/data/counts.ts settledCount), the same base as /status and /results
      results: resultsOf(store.ledgerSummary),
    };
    step("first-answer", asked);
    return Response.json(body, { headers: { "Server-Timing": firstLoadHeader() } });   // how this server's first load went
  }, undefined, tier);
}

const SOON_MS = 250;
function soon<T>(p: Promise<T>): Promise<T | undefined> {
  keepAlive(p);
  return Promise.race([p, new Promise<undefined>((r) => setTimeout(r, SOON_MS))]);
}

function resultsOf(l: Parameters<typeof settledCount>[0]): MetaResponse["results"] {
  const c = settledCount(l);
  const b = liveBase(l);
  return c && b ? { graded: c.settled, wins: c.won, losses: c.lost, avg_pnl: b.avg_pnl } : null;
}

/** Audit, Dec 12: /api/meta is public. ops/monitor.py needs the OddsPapi count (month, used, limit, key); the engine's
 *  error strings and the fair-odds run details stay on the admin page, which reads the store on the server. */
function publicMeta(meta: MetaResponse["meta"]): MetaResponse["meta"] {
  const b = meta.odds_budget;
  if (!b) return meta;
  return { ...meta, odds_budget: { month: b.month, used: b.used, limit: b.limit, key: b.key } };
}
