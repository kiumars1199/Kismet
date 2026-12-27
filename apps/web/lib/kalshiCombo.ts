// Kalshi combo check (docs/18 §5.3): find Kalshi's own combo market for the chosen legs and read its ask.
// Off by default: Kalshi's Developer Agreement bars commercial reuse of its data without written permission
// (docs/16 §2), so it runs only when KALSHI_DATA_PERMISSION=true. Server only.
// Endpoints (docs/18 §5): GET /markets/{ticker}, GET /multivariate_event_collections?associated_event_ticker=,
// then the signed POST /multivariate_event_collections/{collection} (creates or returns the combo market; needs
// KALSHI_API_KEY_ID + KALSHI_PRIVATE_KEY, lib/kalshiAuth.ts); the price is that market's yes ask.
import "@/lib/zod-jitless";
import { z } from "zod";
import { Ticker } from "@/lib/trade/intent";
import { e2eMockOn } from "@/lib/e2e-mock";
import { kalshiAuthConfigured, kalshiAuthHeaders } from "@/lib/kalshiAuth";

export const kalshiDataEnabled = () => process.env.KALSHI_DATA_PERMISSION === "true";
/** Demo exchange while paper trading is on (so a combo found here can be paper-traded), else production data. */
const kalshiBase = () =>
  (e2eMockOn() && process.env.KALSHI_API_BASE) || (process.env.KALSHI_TRADING_ENV === "demo" ? "https://demo-api.kalshi.co/trade-api/v2" : "https://api.elections.kalshi.com/trade-api/v2");

export const ComboCheckBody = z.object({
  legs: z.array(z.object({ ticker: Ticker, side: z.enum(["yes", "no"]) }).strict()).min(2).max(6),
}).strict();
export type ComboCheckBody = z.infer<typeof ComboCheckBody>;
/** ask: Kalshi's yes ask in dollars, exact (combo prices can have sub-cent ticks). ask_cents: the same, rounded. */
export type ComboQuote = { ok: true; ticker: string; ask: number; ask_cents: number } | { ok: false; error: string; code?: string };

type Fetch = typeof fetch;
class KalshiError extends Error {
  constructor(public status: number, public kcode: string | null) { super(`Kalshi ${status}`); }
}
const json = async (f: Fetch, url: string, init?: RequestInit) => {
  const r = await f(url, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(8_000),
    headers: { accept: "application/json", ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers as Record<string, string> | undefined) },
  });
  if (!r.ok) {
    let kcode: string | null = null;
    try {
      const b = (await r.json()) as { code?: unknown; error?: { code?: unknown } };
      kcode = typeof b.code === "string" ? b.code : typeof b.error?.code === "string" ? b.error.code : null;
    } catch { /* no body */ }
    throw new KalshiError(r.status, kcode);
  }
  return r.json() as Promise<Record<string, unknown>>;
};
/** Yes ask in dollars: `yes_ask_dollars` (string) first, else `yes_ask` (cents). */
const askDollars = (m: Record<string, unknown> | undefined): number | null => {
  if (!m) return null;
  const d = Number(m.yes_ask_dollars);
  if (m.yes_ask_dollars != null && Number.isFinite(d) && d > 0 && d < 1) return d;
  return typeof m.yes_ask === "number" && m.yes_ask > 0 && m.yes_ask < 100 ? m.yes_ask / 100 : null;
};

const KNOWN_MS = 60 * 60_000;   // Kalshi allows 5000 new combo markets per user per 7 days; repeats must not hit it again
const PRICE_MS = 10_000;   // its price, as long as a single bet's (kalshi-live.ts LIVE_TTL_MS): it was kept 10 minutes with the market (Dec 27)
/** The combo market Kalshi made for these legs, and its last ask (null: nobody was selling). */
const cache = new Map<string, { made: number; ticker: string; at: number; ask: number | null }>();
export const clearComboCache = () => cache.clear();

const NO_KEY: ComboQuote = { ok: false, error: "Kalshi's own parlay price isn't connected yet.", code: "no_key" };
const CODE_MSG: Record<string, string> = {
  conflicting_leg_outcomes: "Those bets can't all win together, so Kalshi has no parlay for them.",
  duplicated_legs: "The same bet is in this parlay twice.",
  invalid_market_combination: "Kalshi doesn't offer a parlay with this mix of bets.",
};

const quoteOf = (ticker: string, ask: number | null): ComboQuote =>
  ask === null ? { ok: false, error: "No one is selling this parlay on Kalshi right now.", code: "no_ask" } : { ok: true, ticker, ask, ask_cents: Math.round(ask * 100) };

type Ev = { ticker?: string; is_yes_only?: boolean };
export async function lookupCombo({ legs }: ComboCheckBody, f: Fetch = fetch, base = kalshiBase()): Promise<ComboQuote> {
  if (!kalshiAuthConfigured()) return NO_KEY;
  const ckey = legs.map((l) => `${l.ticker}:${l.side}`).sort().join("|");
  const hit = cache.get(ckey);
  if (hit && Date.now() - hit.at < PRICE_MS) return quoteOf(hit.ticker, hit.ask);
  try {
    if (hit && Date.now() - hit.made < KNOWN_MS) {
      // the same market, its price now. One Kalshi no longer has is looked up from the start
      const m = await json(f, `${base}/markets/${encodeURIComponent(hit.ticker)}`).catch((e: unknown) => {
        if (e instanceof KalshiError && e.status === 404) return null;
        throw e;
      });
      if (m) {
        const ask = askDollars(m.market as Record<string, unknown> | undefined);
        cache.set(ckey, { ...hit, at: Date.now(), ask });
        return quoteOf(hit.ticker, ask);
      }
    }
    const events = await Promise.all(legs.map(async (l) => {
      const m = (await json(f, `${base}/markets/${encodeURIComponent(l.ticker)}`)).market as Record<string, unknown> | undefined;
      return typeof m?.event_ticker === "string" ? m.event_ticker : null;
    }));
    if (events.some((e) => !e)) return { ok: false, error: "One of these bets isn't open on Kalshi." };
    if (new Set(events).size < events.length) return { ok: false, error: "Two of these bets are on the same event. Kalshi parlays need different events." };

    const body = await json(f, `${base}/multivariate_event_collections?status=open&associated_event_ticker=${encodeURIComponent(events[0]!)}&limit=200`);
    // ponytail: first page only (200 collections); page with `cursor` if Kalshi grows past that
    const list = ((body.multivariate_contracts ?? body.collections) as Record<string, unknown>[] | undefined) ?? [];
    const evOf = (c: Record<string, unknown>) => (Array.isArray(c.associated_events) ? (c.associated_events as Ev[]) : []);
    const covers = list.filter((c) => typeof c.collection_ticker === "string" && events.every((ev) => evOf(c).some((a) => a.ticker === ev)));
    if (!covers.length) return { ok: false, error: "Kalshi has no parlay for these bets." };
    const sized = covers.filter((c) => (typeof c.size_min !== "number" || legs.length >= c.size_min) && (typeof c.size_max !== "number" || c.size_max <= 0 || legs.length <= c.size_max));
    if (!sized.length) return { ok: false, error: "Kalshi's parlay for these bets takes a different number of bets." };
    const allowed = sized.filter((c) => legs.every((l, i) => l.side === "yes" || !evOf(c).find((a) => a.ticker === events[i])?.is_yes_only));
    if (!allowed.length) return { ok: false, error: "Kalshi only lets you pick Yes on one of these bets in a parlay." };
    const coll = allowed[0]!.collection_ticker as string;

    const url = `${base}/multivariate_event_collections/${encodeURIComponent(coll)}`;
    const auth = kalshiAuthHeaders("POST", url);
    if (!auth) return NO_KEY;
    const found = await json(f, url, {
      method: "POST", headers: auth,
      body: JSON.stringify({ selected_markets: legs.map((l, i) => ({ market_ticker: l.ticker, event_ticker: events[i], side: l.side })), with_market_payload: true }),
    });
    const ticker = found.market_ticker;
    if (typeof ticker !== "string" || !Ticker.safeParse(ticker).success) return { ok: false, error: "Kalshi didn't send a price for this parlay." };
    let ask = askDollars(found.market as Record<string, unknown> | undefined);
    if (ask === null) ask = askDollars((await json(f, `${base}/markets/${encodeURIComponent(ticker)}`)).market as Record<string, unknown> | undefined);
    const now = Date.now();
    cache.set(ckey, { made: now, ticker, at: now, ask });
    return quoteOf(ticker, ask);
  } catch (e) {
    if (e instanceof KalshiError) {
      console.warn("[kalshi combo]", e.message, e.kcode ?? "");
      if (e.status === 401 || e.status === 403) return { ok: false, error: "Kalshi didn't accept our connection.", code: "auth" };
      if (e.status === 429) return { ok: false, error: "Kalshi is busy, try again in a minute." };
      if (e.status === 400 && e.kcode && CODE_MSG[e.kcode]) return { ok: false, error: CODE_MSG[e.kcode]! };
    } else console.warn("[kalshi combo]", (e as Error).message);
    return { ok: false, error: "Couldn't reach Kalshi. Try again in a minute." };
  }
}
