// Dec 23: a new scan threw the front page away and only then built the next one, so whoever came in those seconds waited for all of it (10.7 s
// measured on a fresh server, every ~15 minutes). /api/revalidate now loads the scan and builds its Kalshi list here first; the pages are dropped
// after that, and rebuilding them takes what a warm server takes. Best effort: on a failure or past WARM_MAX_MS the pages are dropped as before.
import { FREE_BEST_BETS_A_DAY } from "@/lib/entitlements";
import { BY_CHANCE, homeParams, RANGES } from "@/lib/ice-home";
import { parse } from "@/lib/filters/url";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { bestBetsQuery } from "./counts";
import { freeView } from "./gate";
import { kalshiListBody } from "./respond";
import { getStoreFor } from "./store";
import { topOrStore } from "./top";

/** Under ops/upload.py's 30 s timeout for the call. */
export const WARM_MAX_MS = 20_000;

/** What the landing reads, for the scan just published (components/landing/Landing.tsx). true = ready in time. */
export async function warmLanding(maxMs = WARM_MAX_MS): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const load = (async () => {
    const store = freeView(await topOrStore("free"));
    if (kalshiDataEnabled()) await kalshiListBody(store, bestBetsQuery({ page_size: FREE_BEST_BETS_A_DAY, strict_tier: true, sort: BY_CHANCE, venue: "kalshi" }), "free", "landing", undefined, undefined, false);
    return true;
  })().catch((e) => { console.warn(`[revalidate] warm failed: ${(e as Error).message}`); return false; });
  const late = new Promise<false>((r) => { timer = setTimeout(() => r(false), maxMs); });
  try { return await Promise.race([load, late]); } finally { clearTimeout(timer); }
}

/** Dec 23: the lists Today opens on (each payout range, Free and paid) from this scan, put in the cache every server shares (lib/data/shared-page.ts).
 *  Without this the first visitor after a quiet spell waited for the list to be worked out. Run after the answer; best effort, never throws.
 *  No live Kalshi prices are asked for: a visitor's own request does that. Returns how many lists are ready. */
export async function warmLists(): Promise<number> {
  if (!kalshiDataEnabled()) return 0;
  let ready = 0;
  for (const tier of ["free", "premium"] as const) {
    for (const range of RANGES) {
      try {
        const f = parse(homeParams(range));
        const load = async () => { const s = await getStoreFor(tier); return tier === "free" ? freeView(s) : s; };
        if (await kalshiListBody(load, { ...f, view: "flags", venue: "kalshi", page: 1 }, tier, "warm", async () => false)) ready++;
      } catch (e) { console.warn(`[revalidate] ${tier} ${range.key} list not ready: ${(e as Error).message}`); }
    }
  }
  return ready;
}
