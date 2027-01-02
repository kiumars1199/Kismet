// A Kalshi list page shared by every server instance (Vercel's data cache).
// Marc, Dec 11 ("still slow on refresh, make the first build faster"): a fresh server built all 160k Kalshi bets (2-4 s) and
// listed them (0.5-1.3 s) before it could answer the first request, and Vercel starts fresh servers often. The list is the same for
// everyone who asks the same query (no user input reaches it), so one server's answer is kept for SHARED_PAGE_TTL_S and a fresh
// server answers the common lists (the home, Today, a payout range) from it without building anything. After the TTL the old answer
// is served while one request builds the new one in the background (the data cache is stale-while-revalidate).
import { unstable_cache } from "next/cache";
import { e2eMockOn } from "@/lib/e2e-mock";
import type { MarketsResponse } from "@/lib/api";
import type { FilterState } from "@/lib/filters/state";

/** The data is cached 120 s per server already; an answer at most this old is the same as a warm server's. */
export const SHARED_PAGE_TTL_S = 60;
/** The data cache hands out its old answer while it makes the new one, however old it is: after a quiet night the first visitor got last evening's
 *  list (Dec 23). An answer made longer ago than this (two scans) is worked out again before it is shown. */
export const SHARED_PAGE_MAX_AGE_S = 30 * 60;
/** Bump when the shape of a list page changes, so a deploy never reads a page an older build wrote. */
const VERSION = "kalshi-list-v4";

/** On Vercel only (the data cache exists there), and never with the e2e mock data. SHARED_PAGE_CACHE=0 turns it off. */
export function sharedPageOn(): boolean {
  return !!process.env.VERCEL && process.env.SHARED_PAGE_CACHE !== "0" && !e2eMockOn();
}

/** The cache key of a list query: the whole filter state, keys in a fixed order. */
// (Audit, Dec 12: JSON.stringify with a key list filters nested objects too, so the old key dropped sort.key / sort.dir and every sort shared one
// page.) The top-level keys are put in a fixed order; nested values are kept whole.
export const sharedPageKey = (q: FilterState): string =>
  JSON.stringify(Object.fromEntries(Object.keys(q).sort().map((k) => [k, (q as Record<string, unknown>)[k]])));

export type SharedPage = { page: MarketsResponse; scanned_at: number };

/** `lane`: whose list this is ("" = paid, "free", ...). It is part of the key, so a Free page and a paid page never answer for each other.
 *  `compute`'s answer for `q`, from the shared cache when another server worked it out in the last SHARED_PAGE_TTL_S.
 *  null (this server has no Kalshi data) is never kept: one server that couldn't read Kalshi's list told every other one there was none, for a
 *  minute and, in a quiet hour, for the next visitor too (Jan 2). Any cache failure computes here instead. */
export async function sharedKalshiPage(q: FilterState, compute: () => Promise<SharedPage | null>, lane = ""): Promise<SharedPage | null> {
  if (!sharedPageOn()) return compute();
  let hit: { made: number; value: SharedPage }, none = false;
  try {
    hit = await unstable_cache(async () => {
      const value = await compute();
      if (!value) { none = true; throw new Error("no Kalshi data"); }   // an error is not kept, and the last good page stays
      return { made: Date.now(), value };
    }, [VERSION, sharedPageKey(q), ...(lane ? [`lane:${lane}`] : [])], { revalidate: SHARED_PAGE_TTL_S, tags: [VERSION] })();
  } catch (e) {
    if (none) return null;
    console.warn(`[shared-page] cache unavailable: ${(e as Error).message}`);
    return compute();
  }
  return Date.now() - hit.made > SHARED_PAGE_MAX_AGE_S * 1000 ? compute() : hit.value;
}

/** Something small and plain every server shares for SHARED_PAGE_TTL_S, like the pages above. `compute` throws for an answer not to be kept. Off Vercel it is worked out here each time. */
export async function sharedFlag<T = boolean>(name: string, compute: () => Promise<T>, ttlS = SHARED_PAGE_TTL_S): Promise<T> {
  if (!sharedPageOn()) return compute();
  try {
    return await unstable_cache(compute, [VERSION, `flag:${name}`], { revalidate: ttlS, tags: [VERSION] })();
  } catch (e) {
    console.warn(`[shared-page] cache unavailable: ${(e as Error).message}`);
    return compute();
  }
}
