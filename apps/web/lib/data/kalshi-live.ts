// K1: Kalshi's live BUY prices for the rows a page shows (never the crawl's, which is minutes old). One batched call per page:
//   GET {base}/markets?tickers=a,b,...   (public market data, no key; the host lib/kalshiCombo.ts and pipeline/fetch_kalshi.py use)
// The number is Kalshi's own ask for the side bought: yes_ask for Yes, no_ask for No. Read from the exact `*_dollars` string when present
// ("0.5250"), else the integer cents. Never last_price, mid or bid. Cached 10 s per ticker, one request in flight per batch, 3 s timeout:
// on any failure the caller keeps the crawled price and says how old it is. Kalshi quotes are live for every plan (no Free delay): a Kalshi
// price shown 15 minutes old would not match kalshi.com. Server only; the browser never calls Kalshi.
import { e2eMockOn } from "@/lib/e2e-mock";
import type { Market } from "@/lib/types";

/** dollars (0-1), exactly as Kalshi sends them; null = Kalshi answered and nobody is selling that side right now; at = unix s.
 *  A ticker Kalshi did not answer for is absent from liveQuotes' result instead (the caller keeps the crawled price with its age). */
/** yesSize / noSize: contracts on sale at that price, when Kalshi says. */
export interface LiveQuote { yes: number | null; no: number | null; at: number; yesSize?: number; noSize?: number }
type Fetch = typeof fetch;

export const LIVE_TTL_MS = 10_000;
export const LIVE_TIMEOUT_MS = 3_000;
/** How long a search or the /markets list waits for Kalshi before it shows the crawl's price. Kalshi's answer still lands in the 10 s cache for the next look. */
export const LIST_WAIT_MS = 700;
export const LIVE_BATCH_MAX = 100;
export const LIVE_CHUNK = 20;

/** When Kalshi was last read for any of these bets, unix s: `since` for liveQuotes. 0: no price of Kalshi's in them. */
export const readAt = (ms: readonly Pick<Market, "sides">[]): number => ms.reduce((a, m) => Math.max(a, ...m.sides.map((s) => s.xvenue?.at ?? 0)), 0);

/** Same host as lib/kalshiCombo.ts. The e2e run points it at its in-app Kalshi stand-in (never on a real deployment: e2eMockOn). */
export const kalshiBase = () => (e2eMockOn() && process.env.KALSHI_API_BASE) || "https://api.elections.kalshi.com/trade-api/v2";

/** Live quotes are on unless KALSHI_LIVE=0; off under Vitest and DATA_CLOCK=scan (frozen fixtures) unless a stand-in host is set or a test forces them. */
let forced: Fetch | null = null;
export const _setKalshiFetch = (f: Fetch | null) => { forced = f; cache.clear(); inflight.clear(); };
export const liveQuotesOn = () =>
  !!forced || (process.env.KALSHI_LIVE !== "0" && (!!(e2eMockOn() && process.env.KALSHI_API_BASE) || (!process.env.VITEST && process.env.DATA_CLOCK !== "scan")));

const cache = new Map<string, { q: LiveQuote; until: number }>();
const inflight = new Map<string, Promise<void>>();

/** A Kalshi price field as dollars: the `*_dollars` string when it parses (exact, sub-cent allowed), else the integer cents / 100. A price of
 *  0 or less, or 1 or more, is "no ask" (null). */
export function askDollars(m: Record<string, unknown>, side: "yes" | "no"): number | null {
  const ok = (x: number) => (Number.isFinite(x) && x > 0 && x < 1 ? x : null);
  const d = m[`${side}_ask_dollars`];
  if (typeof d === "string" && d.trim() !== "") return ok(Number(d));
  const c = m[`${side}_ask`];
  return typeof c === "number" ? ok(c / 100) : null;
}

/** How many contracts are on sale at each side's own ask. Buying No fills against the resting Yes bids, so its size is the Yes bid's. */
function askSizes(m: Record<string, unknown>): Pick<LiveQuote, "yesSize" | "noSize"> {
  const n = (k: string) => {
    const v = m[k];
    const x = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    return typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined;
  };
  const yes = n("yes_ask_size_fp"), no = n("yes_bid_size_fp");
  return { ...(yes !== undefined ? { yesSize: yes } : {}), ...(no !== undefined ? { noSize: no } : {}) };
}

/** Quotes for `tickers` (deduped, at most LIVE_BATCH_MAX): fresh ones from the 10 s cache, the rest in one request. Tickers Kalshi did not
 *  answer for, and everything on a timeout or error, are simply absent from the result. `allow` runs only before a real Kalshi request (the
 *  caller's rate limit); false skips the request. `waitMs`: answer with what is there by then (Dec 26: a slow Kalshi held a search for 3 s).
 *  `since`: when the caller's own prices were read, unix s. With no answer in time, a quote this server read after that is nearer Kalshi's price than they
 *  are, so it is used, with the time it was read (Jan 1: a list at Kalshi's price opened a bet at the crawl's, up to half an hour older). Without
 *  `since` only fresh quotes come back (Live says "right now"). A side nobody sold then may be sold now: such a quote is not used. */
export async function liveQuotes(tickers: string[], opts: { fetch?: Fetch; now?: () => number; allow?: () => Promise<boolean>; waitMs?: number; since?: number } = {}): Promise<Map<string, LiveQuote>> {
  const now = opts.now ?? Date.now;
  const f = opts.fetch ?? forced ?? fetch;
  const want = [...new Set(tickers)].slice(0, LIVE_BATCH_MAX);
  const missing = want.filter((t) => !((cache.get(t)?.until ?? 0) > now()));
  if (missing.length) {
    const key = [...missing].sort().join(",");
    let p = inflight.get(key);
    if (!p) {
      p = (async () => {
        if (opts.allow && !(await opts.allow())) return;
        try {
          // chunks of LIVE_CHUNK tickers, as pipeline/fetch_kalshi.py does (TICKER_BATCH); a failed chunk leaves only its rows on the crawl
          const chunks: string[][] = [];
          for (let i = 0; i < missing.length; i += LIVE_CHUNK) chunks.push(missing.slice(i, i + LIVE_CHUNK));
          const bodies = await Promise.all(chunks.map(async (c) => {
            try {
              const res = await f(`${kalshiBase()}/markets?tickers=${encodeURIComponent(c.join(","))}&limit=${LIVE_CHUNK}`, {
                cache: "no-store", signal: AbortSignal.timeout(LIVE_TIMEOUT_MS), headers: { accept: "application/json" },
              });
              if (!res.ok) throw new Error(`Kalshi ${res.status}`);
              return (await res.json()) as { markets?: Record<string, unknown>[] };
            } catch (e) { console.warn("[kalshi live]", (e as Error).message); return {}; }
          }));
          const at = Math.floor(now() / 1000);
          for (const m of bodies.flatMap((b) => b.markets ?? [])) {
            if (typeof m.ticker !== "string") continue;
            cache.set(m.ticker, { q: { yes: askDollars(m, "yes"), no: askDollars(m, "no"), at, ...askSizes(m) }, until: now() + LIVE_TTL_MS });
          }
        } catch (e) {
          console.warn("[kalshi live]", (e as Error).message);   // the crawled price stays, with its age
        }
      })().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    if (opts.waitMs === undefined) await p;
    else {
      let t: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([p, new Promise<void>((r) => { t = setTimeout(r, opts.waitMs); })]);
      clearTimeout(t);
    }
  }
  const out = new Map<string, LiveQuote>();
  const since = opts.since ?? Infinity;
  for (const t of want) {
    const c = cache.get(t);
    if (c && (c.until > now() || (c.q.at > since && c.q.yes !== null && c.q.no !== null))) out.set(t, c.q);
  }
  return out;
}
