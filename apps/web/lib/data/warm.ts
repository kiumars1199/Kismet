// Dec 23: a new scan threw the front page away and only then built the next one, so whoever came in those seconds waited for all of it (10.7 s
// measured on a fresh server, every ~15 minutes). /api/revalidate now loads the scan and builds its Kalshi list here first; the pages are dropped
// after that, and rebuilding them takes what a warm server takes. Best effort: on a failure or past WARM_MAX_MS the pages are dropped as before.
import { FREE_BEST_BETS_A_DAY } from "@/lib/entitlements";
import { BY_CHANCE } from "@/lib/ice-home";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { bestBetsQuery } from "./counts";
import { freeView } from "./gate";
import { kalshiListBody } from "./respond";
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
