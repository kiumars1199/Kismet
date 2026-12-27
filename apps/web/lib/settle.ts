// Market settlement from Polymarket (Gamma + CLOB prices-history) and Kalshi (its public market result), server only.
// Shared by POST /api/settle (demo journal in the browser) and the /api/settle/run cron (Supabase journal).
// winner null + resolved = void (50/50). closing price = each side's last trade before the market's end, for CLV.
import type { SupabaseClient } from "@supabase/supabase-js";
import { kalshiGrades, settlePatch, type Settlement } from "@/lib/journal";
import type { JournalEntry } from "@/lib/repo/types";
import { readPages } from "@/lib/pages";

const GAMMA = "https://gamma-api.polymarket.com";
const CLOB = "https://clob.polymarket.com";
const KALSHI = "https://api.elections.kalshi.com/trade-api/v2";
const TTL_MS = 10 * 60_000;


// ponytail: per-instance memory cache; resolved results never change, open ones re-check after TTL
const cache = new Map<string, { at: number; v: Settlement }>();
const OPEN: Settlement = { resolved: false, winner_side_index: null, closing_prices: [null, null] };

export const arr = (x: unknown): string[] => {
  if (Array.isArray(x)) return x.map(String);
  try { const v = JSON.parse(String(x)); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

async function closingPrice(token: string | undefined, endSec: number): Promise<number | null> {
  if (!token) return null;
  try {
    const { history } = await json<{ history?: { t: number; p: number }[] }>(
      `${CLOB}/prices-history?${new URLSearchParams({ market: token, interval: "max", fidelity: "60" })}`);
    const before = (history ?? []).filter((h) => h.t <= endSec && Number.isFinite(h.p));
    return before.length ? before[before.length - 1]!.p : null;
  } catch {
    return null; // CLV skipped when history is unavailable
  }
}

/** A Kalshi bet or parlay (side 0 = Yes, 1 = No), graded by Kalshi's own published result. Only once it is final: "determined" can
 *  still be amended or disputed. A market with no winner (a called-off game, a player who didn't play) pays each side part of the dollar: result
 *  "scalar" and what Yes got in settlement_value_dollars (9 of 2,000 settled bets on Dec 26). Such a bet stayed "Open" in My bets for good. No
 *  closing price: Kalshi's last trade can be from mid-game, which is not the price before the start that CLV compares with. */
interface KalshiMarket { ticker?: string; status?: string; result?: string; settlement_value_dollars?: string }
function kalshiSettlement(market: KalshiMarket | undefined): Settlement {
  const final = market?.status === "finalized" || market?.status === "settled";
  const win = market?.result === "yes" ? 0 : market?.result === "no" ? 1 : null;
  const paid = Number.parseFloat(market?.settlement_value_dollars ?? "");
  if (final && market?.result === "scalar" && paid >= 0 && paid <= 1) return { resolved: true, winner_side_index: null, closing_prices: [null, null], yes_paid: paid };
  return final && win !== null ? { resolved: true, winner_side_index: win, closing_prices: [null, null] } : OPEN;
}
const settleKalshi = async (ticker: string): Promise<Settlement> =>
  kalshiSettlement((await json<{ market?: KalshiMarket }>(`${KALSHI}/markets/${encodeURIComponent(ticker)}`)).market);

/** Tickers in one request, as the scanner asks (pipeline/fetch_kalshi.py TICKER_BATCH). */
const TOGETHER = 20;
/** Waits before asking again when Kalshi says it is too busy (429). */
const AGAIN_MS = [1_000, 3_000];
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Kalshi's answers for many bets, a few requests in a row, kept for settleOne. Dec 27: each bet was a request of its own, 8 at once; past Kalshi's
 * limit the rest were refused, read as "no result yet", and waited a day for the next run. Gives back the ids Kalshi was too busy for (or that there
 * was no time for): not to be asked one by one now. One missing from an answer, or a request that failed otherwise, is left to settleOne.
 */
export async function settleTogether(ids: readonly string[], forMs: number, wait = pause, clock = Date.now): Promise<Set<string>> {
  const t0 = clock(), byTicker = new Map<string, string[]>();
  for (const id of new Set(ids)) {
    const ticker = kalshiGrades(id), hit = cache.get(id);
    if (ticker === null || (hit && (hit.v.resolved || clock() - hit.at < TTL_MS))) continue;
    byTicker.set(ticker, [...(byTicker.get(ticker) ?? []), id]);
  }
  const tickers = [...byTicker.keys()], refused = new Set<string>();
  if (tickers.length < 2) return refused;
  let busy = false;
  for (let i = 0; i < tickers.length; i += TOGETHER) {
    const part = tickers.slice(i, i + TOGETHER);
    let ok = !busy && clock() - t0 < forMs;
    for (let n = 0; ok; n++) {
      const res = await fetch(`${KALSHI}/markets?${new URLSearchParams({ tickers: part.join(","), limit: String(TOGETHER) })}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) }).catch(() => null);
      if (res?.ok) {
        const { markets = [] } = (await res.json().catch(() => ({}))) as { markets?: KalshiMarket[] };
        for (const m of markets) for (const id of byTicker.get(m.ticker ?? "") ?? []) cache.set(id, { at: clock(), v: kalshiSettlement(m) });
        break;
      }
      if (res?.status !== 429) break;
      const ms = AGAIN_MS[n];
      if (ms === undefined || clock() - t0 + ms >= forMs) { ok = false; busy = true; } else await wait(ms);
    }
    if (!ok) for (const t of part) for (const id of byTicker.get(t)!) refused.add(id);
  }
  return refused;
}

/** How Polymarket says a market ended. `win` null when resolved: no winner (50/50). */
export function gammaResult(m: Record<string, unknown>): { resolved: boolean; win: 0 | 1 | null } {
  const prices = arr(m.outcomePrices).map(Number), uma = String(m.umaResolutionStatus ?? "");
  const resolved = m.closed === true && prices.length === 2 && (uma === "" || uma === "resolved") &&
    (prices.some((p) => p >= 0.99) || prices.every((p) => Math.abs(p - 0.5) < 0.01));
  const win = resolved ? prices.findIndex((p) => p >= 0.99) : -1;
  return { resolved, win: win === 0 || win === 1 ? win : null };
}

export async function settleOne(id: string): Promise<Settlement> {
  const hit = cache.get(id);
  if (hit && (hit.v.resolved || Date.now() - hit.at < TTL_MS)) return hit.v;
  try {
    const ticker = kalshiGrades(id);
    if (ticker !== null) {
      const v = await settleKalshi(ticker);
      cache.set(id, { at: Date.now(), v });
      return v;
    }
    const m = await json<Record<string, unknown>>(`${GAMMA}/markets/${encodeURIComponent(id)}`);
    const { resolved, win } = gammaResult(m);
    let v: Settlement = OPEN;
    if (resolved) {
      const end = Date.parse(String(m.endDate ?? m.closedTime ?? "")) / 1000;
      const closedAt = Date.parse(String(m.closedTime ?? "").replace(" ", "T").replace(/\+00$/, "Z")) / 1000;
      const cutoff = Math.min(...[end, closedAt].filter(Number.isFinite), Date.now() / 1000);
      const tokens = arr(m.clobTokenIds);
      const [c0, c1] = await Promise.all([closingPrice(tokens[0], cutoff), closingPrice(tokens[1], cutoff)]);
      v = { resolved: true, winner_side_index: win, closing_prices: [c0, c1] };
    }
    cache.set(id, { at: Date.now(), v });
    return v;
  } catch {
    return OPEN; // unknown market or Gamma down: try again next load
  }
}

type Row = JournalEntry & { user_id: string };

/** The job may run 60 s (app/api/settle/run); it stops asking in time to finish what it has. Kalshi's bets are asked for first, all together. */
const ASK_MS = 40_000, TOGETHER_MS = 15_000;

/**
 * Settles every user's open journal rows (service role). Patches only what changed, so a second run is a no-op.
 * Dec 25: it read the 1,000 oldest rows. The ones that never get an answer (a called-off game, a market with no price history) stayed at the front for
 * good, and once there were 1,000 of them no newer bet would have got its result. Now all are read; bets with no result go first, those only
 * missing a closing price after; and each day starts further along, so when time runs out it is not always the same bets left over.
 */
export async function settleJournal(db: SupabaseClient, now = new Date(), settle = settleOne, clock = Date.now, together: (ids: string[], forMs: number) => Promise<Set<string>> = settle === settleOne ? settleTogether : async () => new Set()):
  Promise<{ rows: number; markets: number; updated: number; failed: number; left: number }> {
  const t0 = clock();
  const rows = await readPages<Row>((from, to) => db.from("journal").select("*")
    .or("result.is.null,closing_price.is.null")
    .or("result.is.null,market_id.not.like.kalshi*")   // both must hold: a graded Kalshi bet never gets a closing price (needsSettling), so it isn't read again
    .or("market_id.not.like.own-*").or("market_id.not.like.combo-*")   // no site has a result for these
    .order("placed_at", { ascending: true }).order("id").range(from, to), "journal");
  const byMarket = new Map<string, Row[]>();
  for (const r of rows) byMarket.set(r.market_id, [...(byMarket.get(r.market_id) ?? []), r]);
  const waiting = (id: string) => byMarket.get(id)!.some((r) => r.result === null);
  const day = Math.floor(now.getTime() / 86_400_000);
  const fromToday = (l: string[]) => { const at = l.length ? (day * 500) % l.length : 0; return [...l.slice(at), ...l.slice(0, at)]; };
  const all = [...byMarket.keys()];
  const every = [...fromToday(all.filter(waiting)), ...fromToday(all.filter((id) => !waiting(id)))];
  const busy = await together(every, TOGETHER_MS), ids = every.filter((id) => !busy.has(id));
  let updated = 0, failed = 0, asked = 0;
  const save = async (r: Row, s: Settlement) => {
    const row = { ...r, price: Number(r.price), shares: Number(r.shares), fee: Number(r.fee ?? 0),
      closing_price: r.closing_price == null ? null : Number(r.closing_price) };
    const patch = settlePatch(row, s, now);
    if (!patch) return;
    let q = db.from("journal").update(patch).eq("id", r.id).eq("user_id", r.user_id);
    if (patch.result) q = q.is("result", null);   // never overwrite a result set meanwhile
    const { error: e } = await q;
    if (e) failed++; else updated++;
  };
  // 8 markets at a time, each one's bets saved before the next: a run cut short keeps what it did
  for (; asked < ids.length && clock() - t0 < ASK_MS; asked += 8) {
    await Promise.all(ids.slice(asked, asked + 8).map(async (id) => {
      const s = await settle(id);
      for (const r of byMarket.get(id)!) await save(r, s);
    }));
  }
  const left = Math.max(0, ids.length - asked) + busy.size;
  if (left) console.warn(`[settle] out of time, or Kalshi too busy (${busy.size}): ${left} of ${every.length} markets left for the next run`);
  return { rows: rows.length, markets: every.length, updated, failed, left };
}
