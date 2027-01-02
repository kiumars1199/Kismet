// Server helpers shared by the API routes.
import { ctxOf, livePrices, repriceMarkets, repricePage, type QuoteSource } from "@/lib/reprice";
import { DelayedPending, getKalshiIndex, getPolymarketIndex, getStore, getStoreFor, type Store } from "./store";
import { feeMultOf, rowAtAsk, searchKalshi } from "./kalshi-index";
import { getKalshiHomeStore, kalshiBetMarket, withLiveAsks } from "./kalshi-home";
import { sharedKalshiPage } from "./shared-page";
import { LIST_WAIT_MS, liveQuotes, liveQuotesOn, readAt } from "./kalshi-live";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { kalshiHomeDefault, kalshiTickerOf } from "@/lib/kalshiHome";
import { searchUnpriced } from "./polymarket-index";
import { canBeta } from "@/lib/beta";
import { botCheck, clientIp, clientKey, noteRows, rateLimit, rowBudget, verifiedBot, type Rule } from "@/lib/abuse";
import { getMe, type Me } from "@/lib/auth/server";
import { isAdminEmail } from "@/lib/admin/core";
import { DEMO_MODE } from "@/lib/config";
import { StepTimer, instanceLine } from "./timing";
import { freeView, gateMarket, gateMarkets, isFreeView, readsAbovePrice } from "./gate";
import { categoryRecord, coarseCurve, curve, segmentOf } from "./model";
import { FREE_PER_RANGE, can, type Tier } from "@/lib/entitlements";
import { freeUsOn } from "./counts";
import { honestList } from "./honest";
import { BY_CHANCE, RANGES, chanceP } from "@/lib/ice-home";
import { gameOf, isKalshiGame, isKalshiWinner } from "@/lib/kalshiGame";
import { rangePays } from "@/lib/betFigures";
import { eachOf, severalAsked } from "@/lib/check/several";
import { teamPlays } from "@/lib/check/named-side";
import { onPlayer, withoutNumber, withoutStat } from "@/lib/check/without-number";
import { withoutOdds } from "@/lib/check/typed-odds";
import { asksNothing } from "@/lib/check/asks-nothing";
import { byRank, hasEdge } from "./edge";
export { freeUsOn };
import { delayMin, rowCap } from "@/lib/settings-core";
import { HONEST_IGNORES, apply, firstOf, homeOrder, isSports, nowFor, openOnly, sportsFirstOn, type Row } from "@/lib/filters/apply";
import { nearLines } from "@/lib/filters/nearLines";
import { sideTyped } from "@/lib/filters/sideTyped";
import { KALSHI_KEYS, kalshiFiltered, kalshiKeeps } from "@/lib/filters/kalshiList";
import { parse, serialize } from "@/lib/filters/url";
import { RELAX_STEPS, parse as readSearch, relax, removeChip, relaxedNote, type ParsedQuery } from "@/lib/search/parse";
import { BEST_BETS_VERDICTS, CLOSING_SOON, defaultState, tierOf, type FilterState } from "@/lib/filters/state";
import { DELAYED_PENDING, delayedPendingLine, type EventResponse, type MarketResponse, type MarketsResponse } from "@/lib/api";
import type { LedgerStats, StoreMarket } from "@/lib/types";
import { proofLine, type Proof } from "@/lib/proof";
import { headers } from "next/headers";
import { profileTopics } from "@/lib/repo/server";
import { wantsSavedTopics } from "@/lib/filters/default-topics";
import { pausedResponse } from "@/lib/account/pause";

/** RT-15: tier-shaped bodies must never sit in a shared cache. A route's own private Cache-Control is kept. */
export function noStore(res: Response): Response {
  if (!/\bprivate\b|no-store/.test(res.headers.get("cache-control") ?? "")) res.headers.set("Cache-Control", "private, no-store");
  res.headers.append("Vary", "Cookie");
  return res;
}

/** The store for `tier` (undefined = the newest scan); a load failure becomes a private 503 Response instead of a crash.
 *  Free with no delayed copy yet gets the honest "first update shortly" body (code DELAYED_PENDING). */
async function loadStore(tier: Tier | undefined, headers?: HeadersInit): Promise<Store | Response> {
  try {
    return tier ? await getStoreFor(tier) : await getStore();
  } catch (e) {
    if (e instanceof DelayedPending) {
      console.warn(e.message);
      const h = new Headers(headers);
      h.set("Retry-After", "60");
      return noStore(Response.json({ error: delayedPendingLine(delayMin("free")), code: DELAYED_PENDING }, { status: 503, headers: h }));
    }
    console.error("[api] store load failed", e);
    return noStore(Response.json({ error: "Data is temporarily unavailable" }, { status: 503, headers }));
  }
}

/** Runs `fn` with the store; a store load failure becomes 503 instead of a crash. With `tier`, Free gets the
 *  delayed scan (getStoreFor), so scan meta matches the data that tier sees; the body is private either way. */
export async function withStore(fn: (store: Store) => Response | Promise<Response>, headers?: HeadersInit, tier?: Tier): Promise<Response> {
  const store = await loadStore(tier, headers);
  if (store instanceof Response) return store;
  return noStore(await fn(store));
}

/** Like withStore, for tier-shaped routes: resolves the caller's plan (server-side, docs/15), runs BotID and the
 *  route's rate limit (in parallel, before the store load, so a refused request costs nothing), and serves free users the
 *  delayed scan. `fn` must shape its body with lib/data/gate.ts. `bot: false` = no BotID (extension-facing routes). */
export async function withTier(
  req: Request, rule: Rule,
  fn: (store: Store, tier: Tier, me: Me, t: StepTimer) => Response | Promise<Response>,
  { headers, bot = true, early, me: given }: {
    headers?: HeadersInit; bot?: boolean;
    /** The caller, when the route verified it another way than the cookie (the extension's bearer token: audit, Dec 12). */
    me?: Me;
    /** Runs before the store loads, with a way to load it: a Response ends the request (no store load unless it asked), undefined goes on to `fn`. */
    early?: (tier: Tier, me: Me, t: StepTimer, store: () => Promise<Store>) => Promise<Response | undefined>;
  } = {},
): Promise<Response> {
  const t = new StepTimer();
  const me = given ?? await getMe();
  t.mark("auth");
  const paused = pausedResponse(me);   // F8: a paused account gets no data
  if (paused) return paused;
  // P6: BotID and the rate limit run side by side; the store loads only after both pass (a refused request costs nothing)
  const [botRefused, limited] = await Promise.all([bot ? botCheck() : null, rateLimit(rule, clientKey(req, me.user?.id))]);
  t.mark("guard");
  const refused = botRefused ?? limited;
  if (refused) return noStore(refused);
  const finish = (res: Response): Response => {
    t.mark("rest");
    // Marc, Dec 10 (20-30 s a filter): an admin sees where a list request's time went (lib/data/timing.ts); nobody else gets these headers
    if (me.user && isAdminEmail(me.user, process.env.ADMIN_EMAILS, DEMO_MODE)) {
      res.headers.set("Server-Timing", t.header());
      res.headers.set("X-Kismet-Instance", instanceLine());
    }
    return res;
  };
  if (early) {
    let p: Promise<Store> | undefined;
    const lazy = async () => {
      const s = await (p ??= loadStore(me.tier, headers).then((x) => { if (x instanceof Response) throw new EarlyRefused(x); return x; }));
      return can(me.tier, "exact_edge") ? s : freeView(s);
    };
    try {
      const res = await early(me.tier, me, t, lazy);
      if (res) return finish(noStore(res));
    } catch (e) {
      if (e instanceof EarlyRefused) return e.res;
      throw e;
    }
  }
  const store = await loadStore(me.tier, headers);
  t.mark("data");
  if (store instanceof Response) return store;
  return finish(noStore(await fn(can(me.tier, "exact_edge") ? store : freeView(store), me.tier, me, t)));   // RT-04: Free filters on what it sees
}
/** withTier's early step needed the store and it could not load (503): that answer is the request's. */
class EarlyRefused extends Error {
  constructor(readonly res: Response) { super("store unavailable"); }
}

/** Server Components: the honest "first update shortly" line when Free has no delayed scan yet; any other error rethrows. */
export function pendingLine(e: unknown): string {
  if (e instanceof DelayedPending) return delayedPendingLine(delayMin("free"));
  throw e;
}

/** A page load refused by pageStore / pageBudget (RT3-02): the page renders its "slow down" state. */
export class SlowDown extends Error {
  constructor() { super("rate limited"); }
}

/** RT3-02: /m/[id] and /event/[id] page loads carry the same data as /api/markets/[id] and /api/events/[id], so they
 *  get the same `markets` rate limit (keyed like the API: user id, else platform IP), checked before the store load.
 *  Throws SlowDown when refused. Wrap the page's load() in React cache() so generateMetadata and the page count once. */
export async function pageStore(): Promise<{ store: Store; tier: Tier; me: Me; req: Request; bot: boolean }> {
  const ctx = await pageCtx();
  return { ...ctx, store: await ctx.store() };
}
/** pageStore with the store loaded on first ask (once): a page answered from the shared Kalshi page loads no bet data. */
async function pageCtx(): Promise<{ store: () => Promise<Store>; tier: Tier; me: Me; req: Request; bot: boolean }> {
  const [me, h, bot] = await Promise.all([getMe(), headers(), verifiedBot()]);
  const req = new Request("http://page/", { headers: h });
  if (!bot && (await rateLimit("markets", clientKey(req, me.user?.id)))) throw new SlowDown();
  let p: Promise<Store> | undefined;
  return { store: () => (p ??= getStoreFor(me.tier)), tier: me.tier, me, req, bot };
}

/** RT3-02: Free / signed-out page loads count the markets they show against the RT-03 distinct-row budget
 *  (FREE_ROWS_PER_HOUR, shared with the list routes). Throws SlowDown past it. Paid tiers: no budget, like the API. */
export async function pageBudget({ tier, me, req, bot }: { tier: Tier; me: Me; req: Request; bot?: boolean }, ids: string[]): Promise<void> {
  if (can(tier, "live_data") || bot) return;   // verified search bots: owner decision, see verifiedBot()
  if (await rowBudget(req, me.user?.id, ids)) throw new SlowDown();
  await noteRows(req, me.user?.id, ids.length);
}

/** The API side of pageBudget (audit round 2, Dec 12): Free and signed-out callers of the event and market routes count against the same
 *  FREE_ROWS_PER_HOUR budget as the lists and /m, /event pages; before, they were held only by the per-minute rate limit. A Response = refused. */
export async function apiRowBudget(req: Request, tier: Tier, me: Me, ids: string[]): Promise<Response | null> {
  if (can(tier, "live_data")) return null;
  const over = await rowBudget(req, me.user?.id, ids);
  if (over) return over;
  await noteRows(req, me.user?.id, ids.length);
  return null;
}

export const notFound =(what: string, headers?: HeadersInit) => Response.json({ error: `${what} not found` }, { status: 404, headers });

/** One page for the API. When q finds nothing, relax it step by step (docs/13 § honest fallback) and say so. */
// Marc, Dec 10 ("a filter should take milliseconds"): the same filters on the same data give the same answer to everyone (nothing here is
// per user), so an answer is kept PAGE_TTL_MS per store. Short, because "now" moves: a game that starts drops out of the list.
const PAGE_TTL_MS = 30_000;
const FIRST_ROWS = 200;
const PAGE_MAX = 32;   // whole lists of row references: a few MB at most
const pageCache = new WeakMap<Store, Map<string, { at: number; page: MarketsResponse }>>();
/** A copy a caller may filter or sort (the rows themselves are the store's, as always: never changed). */
const ownCopy = (p: MarketsResponse): MarketsResponse => ({ ...p, rows: p.rows.slice() });

export function marketsPage(store: Store, f: FilterState): MarketsResponse {
  // An ungrouped list's first FIRST_ROWS are kept (all of them for a page further on) and paged here, so the list, its next pages and the tab
  // counts (one row each) share one answer. Dec 26: every tap put all 100,000 rows in order to show 20.
  // The honest home list is never grouped (apply ignores group_by_event on it); a search is left to apply as it is.
  if (!f.q && (!f.group_by_event || (f.view === "flags" && f.strict_tier && honestList(store.meta)))) {
    const start = (f.page - 1) * f.page_size;
    const all = cachedPage(store, { ...f, page: 1, page_size: start + f.page_size <= FIRST_ROWS ? FIRST_ROWS : Number.MAX_SAFE_INTEGER });
    return { ...all, page: f.page, page_size: f.page_size, pages: Math.max(1, Math.ceil(all.total / f.page_size)), rows: all.rows.slice(start, start + f.page_size) };
  }
  return ownCopy(cachedPage(store, f));
}

/** Every bet of an ungrouped list, for a caller that reads no counts (each of Free's three payout ranges): marketsPage's rows, not counted and in
 *  no order, so the caller must put them in its own. */
const listRows = (store: Store, f: FilterState): Row[] => cachedPage(store, f, true).rows.slice();

function cachedPage(store: Store, f: FilterState, listOnly = false): MarketsResponse {
  const key = (listOnly ? "rows " : "") + JSON.stringify(f);
  let per = pageCache.get(store);
  if (!per) pageCache.set(store, (per = new Map()));
  const now = Date.now();
  const hit = per.get(key);
  if (hit && now - hit.at >= 0 && now - hit.at < PAGE_TTL_MS) return hit.page;
  const page = marketsPageUncached(store, f, listOnly);
  per.delete(key);
  if (per.size >= PAGE_MAX) per.delete(per.keys().next().value!);   // the oldest answer
  per.set(key, { at: now, page });
  return page;
}

/** "ravens and chiefs", "bills or chiefs": no one bet has both, so who wins each one's games, in the order typed. Kalshi's list did this, Polymarket's found
 *  nothing (Dec 31). A team has a few games open, so they are one page. A game two of the teams play is listed once. */
type Applied = ReturnType<typeof apply>;
function teamsTogether(none: Applied, f: FilterState, find: (q: string) => Applied): Applied | undefined {
  const several = severalAsked(f.q!);
  const each = several && eachOf(several.parts, (p) => { const page = find(`${p} ml`); return page.total && (!several.teams || teamPlays(page.rows, readSearch(p))) ? [page] : []; }, several.any)?.flat();
  if (!each) return undefined;
  const seen = new Set<string>(), once = each.map((page) => { const ids = new Set(page.rows.map((x) => x.market.event_id).filter((id) => !seen.has(id))); ids.forEach((id) => seen.add(id)); return ids; });
  const rows = each.flatMap((page, i) => page.rows.filter((x) => once[i]!.has(x.market.event_id)));
  const groups = none.groups && each.flatMap((page, i) => (page.groups ?? []).filter((g) => once[i]!.has(g.event_id)));
  const sum = (a: Record<string, number>, b: Record<string, number>) => { const out = { ...a }; for (const [k, n] of Object.entries(b)) out[k] = (out[k] ?? 0) + n; return out; };
  const facets = each.slice(1).reduce((all, { facets: x }) => ({
    categories: sum(all.categories, x.categories), topics: sum(all.topics, x.topics), market_types: sum(all.market_types, x.market_types), periods: sum(all.periods, x.periods),
    verdicts: sum(all.verdicts, x.verdicts), pays: sum(all.pays, x.pays), chance: sum(all.chance, x.chance), roi: sum(all.roi, x.roi), closes_h: all.closes_h.map((n, i) => n + (x.closes_h[i] ?? 0)),
  }), each[0]!.facets);
  return { ...none, total: rows.length, ...(groups ? { groups, total_groups: groups.length } : {}), pages: 1, rows: f.page > 1 ? [] : rows, facets };
}

function marketsPageUncached(store: Store, f: FilterState, listOnly = false): MarketsResponse {
  const opts = { quick: listOnly, anyOrder: listOnly, sideTyped };
  let page = apply(store, f, undefined, undefined, opts);
  const orig = page.parsed;
  const near = page.total === 0 && f.q ? nearLines(store, f.q, f.tz) : undefined;
  if (near) {
    const lines = apply(store, { ...f, q: near.q }, undefined, undefined, { ...opts, sideTyped: near.sideTyped });
    if (lines.total) page = { ...lines, search: { chips: orig?.chips ?? [], ...(near.exact ? {} : { relaxed: `No bet in this list matches “${f.q!.trim()}” right now. Showing the nearest numbers instead.` }) } };
  }
  if (page.total === 0 && orig) {
    let p: ParsedQuery = orig;
    for (const step of RELAX_STEPS) {
      const next = relax(p, step);
      if (!next) continue;
      p = next;
      const tried = apply(store, f, undefined, p, opts);
      if (tried.total > 0) {
        page = { ...tried, search: { chips: orig.chips, relaxed: relaxedNote(orig, p) } };
        break;
      }
    }
  }
  if (page.total === 0 && f.q) page = teamsTogether(page, f, (q) => apply(store, { ...f, q, page: 1 }, undefined, undefined, opts)) ?? page;
  // "henry 2 tds", "bills playoffs" (Jan 2): found in Check a bet and on Kalshi, and nothing here. The same words without the number, the odds or "playoffs", and it says so
  const bare = page.total === 0 && f.q ? withoutNumber(f.q, f.tz) ?? withoutOdds(f.q) : undefined;
  // not when the bet typed is open and only outside the payout range picked: nothing stands in for it
  const hidden = page.total === 0 && f.q && (f.pays_min || f.pays_max) ? apply(store, { ...f, pays_min: undefined, pays_max: undefined, page: 1 }, undefined, undefined, opts).total > 0 : false;
  if (bare && !hidden && !asksNothing(bare, store.search.cities)) {
    const tried = apply(store, { ...f, q: bare }, undefined, undefined, opts);
    if (tried.total) page = { ...tried, search: { chips: orig?.chips ?? [], relaxed: `No bet in this list matches “${f.q!.trim()}” right now. Showing “${bare}” instead.` } };
  }
  // "jokic rebounds", "curry 5 threes": that player's or team's other bets, when none is on what was asked for
  const name = page.total === 0 && f.q && !hidden ? withoutStat(bare ?? f.q) : undefined;
  if (name && !asksNothing(name, store.search.cities)) {
    const tried = apply(store, { ...f, q: name }, undefined, undefined, opts);
    if (tried.total && (onPlayer(tried.rows, name) || teamPlays(tried.rows, readSearch(name)))) page = { ...tried, search: { chips: orig?.chips ?? [], relaxed: `No bet in this list matches “${f.q!.trim()}” right now. Showing “${name}” instead.` } };
  }
  const { parsed: _parsed, ...rest } = page;
  let start = 0;
  const groups = rest.groups?.map(({ rows, best: _best, ...g }) => {
    const out = { ...g, start, count: rows.length };
    start += rows.length;
    return out;
  });
  return { ...rest, groups };
}

const byRoi = (a: StoreMarket, b: StoreMarket) => b.best.roi_pct - a.best.roi_pct || a.closes_at - b.closes_at;

/** First `rowCap(tier)` items (Free: 10 rows per request by default, docs/08; site settings can change it). */
const capRows = <T,>(list: T[], tier: Tier) => list.slice(0, rowCap(tier));

/** Open markets of one event; null once every one has closed (routes answer 404). */
export function eventBody(store: Store, markets: StoreMarket[], tier: Tier = "premium"): EventResponse | null {
  // T-cov3: bets with an edge first, in rank order, so the bet Best bets lists for this event leads; then the rest by return
  const sorted = openOnly(markets, nowFor(store)).sort((a, b) => Number(hasEdge(b)) - Number(hasEdge(a)) || (hasEdge(a) ? byRank(a, b) : byRoi(a, b)));
  const m = sorted[0];
  if (!m) return null;
  return {
    event_id: m.event_id, event: m.event, slug: m.slug,
    markets: capRows(sorted, tier).map((x) => gateMarket(x, tier)),
    flags: capRows(sorted.flatMap((x) => store.flagsById.get(x.id) ?? []), tier).map((x) => gateMarket(x, tier)),
  };
}

/** "+3 more in this event" on All bets: which of the event's bets that list counts, in its order. The count is of the bets that match every filter and
 *  the search; opened, it showed all the event's bets at a price that fits, a hundred of them under "+3" (Dec 29). */
export function listedIn(store: Store, body: EventResponse, f: FilterState): { id: string; side_index: 0 | 1 }[] {
  const sent = new Set(body.markets.map((m) => m.id));
  const all = { ...f, view: "markets" as const, favorites_only: undefined, group_by_event: false, page: 1, page_size: Number.MAX_SAFE_INTEGER };
  return apply(store, all, undefined, undefined, { quick: true }).rows.flatMap((r) => (sent.has(r.market.id) ? [{ id: r.market.id, side_index: r.side.side_index }] : []));
}

/** /api/markets/[id] and the /m/[id] page. `shown` = the tier the market itself is shaped for (a Free reveal = "pro"). */
const NONE: LedgerStats = { entries: 0, graded: 0, wins: 0, losses: 0, avg_pnl: null, avg_clv: null };
/** T-290: a category's test record beside the same category's live record (best bets only, like the ledger). */
export function categoryProof(store: Store, cat: string): Proof {
  const l = store.ledgerSummary;
  return proofLine({
    record: categoryRecord(store.backtest, cat), backtest: store.backtest,
    live: l ? (l.by_category[cat] ?? NONE) : null, since: store.ledgerSince, updatedAt: l?.updated_at, who: `${cat} best bets`,
  });
}

/** M7: Free sees its chance in 5-point steps, so a Best bet whose banded chance reads at or below its price would print "90% / price 90%"
 *  on its own page (a direct /m/<id> link). It is not a pick for Free, the same rule that keeps it out of Free's list (readsAbovePrice):
 *  the page gets the plain chance view every other non-pick gets (no gap sentence, no edge). Exact tiers and counted reveals are untouched. */
export function plainForFree(m: StoreMarket, shown: Tier): StoreMarket {
  if (can(shown, "exact_edge") || !hasEdge(m) || readsAbovePrice(m, m.best)) return m;
  const { tier: _t, ...rest } = m;
  return { ...rest, has_edge: false };
}

export function marketBody(store: Store, m: StoreMarket, tier: Tier, shown: Tier = tier, live?: Map<string, StoreMarket>): MarketResponse {
  const segment = segmentOf(m);
  const at = (x: StoreMarket) => live?.get(x.id) ?? x;
  return {
    market: plainForFree(gateMarket(at(store.flagsById.get(m.id) ?? m), shown), shown),   // the flag row carries best.realistic_edge
    segment,
    curve: segmentCurve(store, segment, m.horizon_h, tier, shown),
    backtest: categoryRecord(store.backtest, m.category),
    proof: categoryProof(store, m.category),
    event_markets: siblings(store, m, tier).map((x) => gateMarket(at(x), tier)),
    open_s: m.closes_at - nowFor(store),
  };
}

/** RT3-01: a segment's curve read at any market's mid is that market's exact win chance, so the exact curve goes to paid plans only.
 *  A Free counted reveal (shown = "pro") is exact numbers for ONE market: its chart gets the coarse public curve (10¢ steps, 10 pp,
 *  as /api/model/curve gives Free), never the exact one, which would un-band every other market in the segment (paywall audit, Dec 12). */
function segmentCurve(store: Store, segment: string, h: number, tier: Tier, shown: Tier) {
  if (!can(shown, "exact_edge")) return null;
  const c = curve(store.model, segment, h);
  return c && !can(tier, "exact_edge") ? coarseCurve(c) : c;
}

const siblings = (store: Store, m: StoreMarket, tier: Tier) =>
  capRows(openOnly(store.byEvent.get(m.event_id) ?? [], nowFor(store)).filter((x) => x.id !== m.id), tier);

/** The drawer / market page body at live prices for live tiers (lib/reprice.ts). Gated on the caller's real tier, never
 *  on `shown`: a Free reveal shows exact numbers, but from the delayed scan. */
export async function liveMarketBody(store: Store, m: StoreMarket, tier: Tier, shown: Tier = tier): Promise<MarketResponse> {
  if (!can(tier, "live_data") || !repriceOn()) return marketBody(store, m, tier, shown);
  const own = store.flagsById.get(m.id) ?? m;
  const { markets, at } = await repriceMarkets([own, ...siblings(store, m, tier)], ctxOf(store), quoteSource());
  const body = marketBody(store, m, tier, shown, new Map(markets.map((x) => [x.id, x])));
  return at === undefined ? body : { ...body, price_at: at };
}

/** Several bets' own rows, each as liveMarketBody gives it (same gate, same live prices), in one batched price call. */
export async function liveMarketRows(store: Store, ms: StoreMarket[], tier: Tier): Promise<StoreMarket[]> {
  const own = ms.map((m) => store.flagsById.get(m.id) ?? m);
  const live = can(tier, "live_data") && repriceOn() ? (await repriceMarkets(own, ctxOf(store), quoteSource())).markets : own;
  return live.map((m) => plainForFree(gateMarket(m, tier), tier));
}

/** The top FREE_PER_RANGE rows of each payout range among `rows` (the list as the page filtered it), most likely first: what a Free
 *  list page lets through. Bucketed by the payout the row shows, so it holds for the home's range tabs (one bucket), for the by-payout
 *  and search views (all three) and for the classic list alike, and a page can't disagree with its own allowance. Ties: earlier close, then id. */
// judged on the banded numbers Free is shown, so the allowance is the same whether the rows came from the exact store or freeView
const bandedReadsAbove = (r: Row): boolean => {
  const g = gateMarket(r.market, "free");
  return readsAbovePrice(g, g.sides.find((s) => s.side_index === r.side.side_index) ?? r.side);
};

// `sample` (the front page): only the bets it says yes to, and each game holds one place, its first by the same order, so an early game's winner and
// totals can't take all three. A bet the page would refuse has to go here, before the places are given: afterwards its game is lost with it (Dec 26).
export type SampleTest = (m: StoreMarket) => boolean;
export function freeTopRows(rows: Row[], honest: boolean, sportsFirst = false, n = FREE_PER_RANGE, sample?: SampleTest): Set<string> {
  const chance = (r: Row) => (honest ? chanceP(r.market, r.side) : r.side.win_prob);
  const buckets: Row[][] = RANGES.map(() => []);
  for (const r of rows) {
    const pays = rangePays(r.market, r.side);
    const i = pays === null ? -1 : RANGES.findIndex((g) => pays >= g.min && (g.max === undefined || pays < g.max));
    // Gate 2 (validated list only): a Free pick never reads "90% / price 90%": a row whose banded chance doesn't read above its shown price stays out
    if (i >= 0 && (honest || bandedReadsAbove(r))) buckets[i]!.push(r);
  }
  const ids = new Set<string>();
  for (const b of buckets) {
    // Owner, Dec 7: where a range has Kalshi bets on real games (game winners, spreads, totals), they come before Kalshi props, fantasy and esports.
    // Since Dec 29 the winners come before the spreads and totals, as in the whole list (homeOrder).
    // Polymarket rows (no kalshi_ticker) are untouched; the chance order holds inside each group.
    const games = new Set(b.filter((r) => isKalshiGame(r.market)));
    const later = (r: Row) => (games.size && r.market.kalshi_ticker && !games.has(r) ? 2 : games.has(r) && !isKalshiWinner(r.market, r.side) ? 1 : 0);
    const cmp = (x: Row, y: Row) => later(x) - later(y) || (sportsFirst ? Number(isSports(y)) - Number(isSports(x)) : 0) || chance(y) - chance(x) || x.market.closes_at - y.market.closes_at || (x.market.id < y.market.id ? -1 : 1);
    let from = b;
    if (sample) {
      const best = new Map<string, Row>();
      for (const r of b) if (sample(r.market)) { const k = gameOf(r.market), had = best.get(k); if (!had || cmp(r, had) < 0) best.set(k, r); }
      from = [...best.values()];
    }
    firstOf(from, n, cmp).forEach((r) => ids.add(r.market.id));
  }
  return ids;
}

/** M2b: what Free gets is the top FREE_PER_RANGE (3) bets of each payout range, ranked by chance, so it is the same for everyone on a
 *  scan (no per-user shuffle: nothing personalised). Read from the list the page shows, with the user's own filters (a sport chip
 *  narrows the list the top 3 come from): see freeTopRows. Before this, Free got a random 10 a day from the validated list; that path
 *  is gone with the shuffle (key and day). */
export function freeTop(store: Store, f: FilterState = defaultState()): Set<string> {
  const honest = honestList(store.meta);
  const q = { ...f, view: "flags" as const, strict_tier: honest || f.strict_tier, verdicts: honest ? undefined : f.verdicts ?? BEST_BETS_VERDICTS, page: 1, page_size: Number.MAX_SAFE_INTEGER, group_by_event: false };
  if (honest) return new Set(honestFreeRows(store, q).map((r) => r.market.id));
  return freeTopRows(marketsPage(store, q).rows, false, sportsFirstOn(q, true));
}

/** The honest list's Free allowance: the list run once per payout range (the range's own pays_min/pays_max, so each market's bet is the side
 *  that sits in that range: a 20% / 80% market is a 3x+ bet in one range and a 1.1–1.5x bet in another), the top FREE_PER_RANGE of each.
 *  A request that already names a payout is one range: it is run as it is. A market holds one place: its first range. */
function honestFreeRows(store: Store, f: FilterState): Row[] {
  const named = f.pays_min !== undefined || f.pays_max !== undefined;
  const runs = named ? [f] : RANGES.map((r) => ({ ...f, pays_min: r.min, pays_max: r.max }));
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const q of runs) {
    const rows = named ? marketsPage(store, q).rows : listRows(store, q);
    const keep = freeTopRows(rows.filter((r) => !seen.has(r.market.id)), true, sportsFirstOn(f, true));   // a market an earlier range took doesn't use up this range's places
    for (const r of rows) if (keep.has(r.market.id) && !seen.has(r.market.id)) { seen.add(r.market.id); out.push(r); }
  }
  return named ? out : out.sort(homeOrder(f));
}

/** Free's allowance on an unfiltered home: the top 3 of each range. `_key` and `_now` stay so old callers compile: nothing
 *  is per user or per day any more. */
export const freeSample = (store: Store, _key?: string, _now?: number, us = defaultState().us): Set<string> => freeTop(store, { ...defaultState(), us: us && (honestList(store.meta) || freeUsOn(store)) });

/** Free Best bets: every match is counted (`total` is the real N for "Unlock all N bets"), but only the day's sample
 *  leaves the server, ungrouped (a game group would carry the other bets in it). `free_daily` marks the page as the
 *  Free sample, so the client draws the locked cards from the server's answer, never from its own guess of the tier. */
/** Kalshi's live prices can move a bet out of the range it was picked for, and the likeliest sit right on the edge (90% pays 1.10x), so a Free list
 *  could lose all three of a range (Dec 25). Its page carries this many of each range; freeTrim keeps the 3 once the live prices are on. */
const FREE_SPARES = FREE_PER_RANGE * 3;
function freeCandidates(store: Store, f: FilterState, sample?: SampleTest): Row[] {
  const named = f.pays_min !== undefined || f.pays_max !== undefined;   // one range: the list its page has already made
  const runs = named ? [f] : RANGES.map((r) => ({ ...f, pays_min: r.min, pays_max: r.max }));
  return runs.flatMap((q) => { const rows = named ? marketsPage(store, q).rows : listRows(store, q), keep = freeTopRows(rows, true, sportsFirstOn(f, true), FREE_SPARES, sample); return rows.filter((r) => keep.has(r.market.id)); });
}
/** Free's allowance, at the prices the rows show now: the top 3 of each range, a market in one range only (its first), in the list's order. */
export function freeTrim(rows: Row[], f: FilterState, sample?: SampleTest): Row[] {
  const seen = new Set<string>(), out: Row[] = [];
  for (const g of RANGES) {
    const here = rows.filter((r) => { const p = rangePays(r.market, r.side); return p !== null && p >= g.min && (g.max === undefined || p < g.max) && !seen.has(r.market.id); });
    const keep = freeTopRows(here, true, sportsFirstOn(f, true), FREE_PER_RANGE, sample);
    for (const r of here) if (keep.has(r.market.id) && !seen.has(r.market.id)) { seen.add(r.market.id); out.push(r); }
  }
  return out.sort(homeOrder(f));
}

function freeFlagsPage(store: Store, f: FilterState, key: string, fallback = false, spares = false, sample?: SampleTest): MarketsResponse {
  const us = f.us && (honestList(store.meta) || freeUsOn(store));   // the sample comes from the set the list shows: US only when the user turned it on
  const q = { ...f, us, page: 1, page_size: Number.MAX_SAFE_INTEGER, group_by_event: false };
  const honest = honestList(store.meta), byRange = honest && f.view === "flags" && !!f.strict_tier;
  const page = marketsPage(store, byRange && f.pays_min === undefined && f.pays_max === undefined ? { ...q, page_size: 1 } : q);   // all ranges: only its counts are read, the rows come from each range's list
  const keep = byRange ? null : freeTopRows(page.rows, honest, sportsFirstOn(q, true));
  const rows = keep ? page.rows.filter((r) => keep.has(r.market.id)) : spares ? freeCandidates(store, q, sample) : honestFreeRows(store, q);
  // First screen after onboarding (fav=1, "Your topics"): when none of the day's sample is in the chosen topics, answer with
  // that user's own unfiltered sample instead (same freeSample, nothing from positions or history), marked so the page says so.
  // T-wt2b: also when the topics have no best bets at all today (page.total 0): the first screen is never empty. The answer says
  // how many the topics have (free_fallback_topic_total), so the page can tell "none today" from "none in your sample".
  if (!rows.length && fallback) {
    const all = freeFlagsPage(store, { ...f, topics: undefined }, key, false, spares, sample);
    if (all.rows.length) return { ...all, free_fallback: true, free_fallback_topic_total: page.total };
  }
  return { ...page, pages: 1, page_size: f.page_size, total_groups: undefined, groups: undefined, rows, free_daily: FREE_PER_RANGE };
}

/** Live re-pricing (lib/reprice.ts) is off for a frozen snapshot (DATA_CLOCK=scan: tests, demo fixtures), under
 *  Vitest, and with LIVE_REPRICE=0. Tests turn it on with `_setReprice`. */
let repriceForced: QuoteSource | null = null;
export const _setReprice = (source: QuoteSource | null) => void (repriceForced = source);
const repriceOn = () => !!repriceForced || (process.env.LIVE_REPRICE !== "0" && process.env.DATA_CLOCK !== "scan" && !process.env.VITEST);
const quoteSource = () => repriceForced ?? livePrices;

/** The /api/markets and /api/flags body for one request, after rate limits. Shared with the server render of
 *  Best bets (firstPage) so the first paint and the API return the same rows and count.
 *  null = a paid page past the last one. */
export async function listBody(store: Store, f: FilterState, tier: Tier, sampleKey: string): Promise<MarketsResponse | null> {
  const body = await listBodyOf(store, f, tier, sampleKey);
  // M2b: `honest` tells the page the rows are the ranked-by-chance list (nothing validates), so it says so and never calls a row a pick
  const honest = f.view === "flags" && !!f.strict_tier && honestList(store.meta);
  return body && { ...body, scanned_at: store.meta.scanned_at, ...(honest ? { honest: true as const } : {}) };   // QA-A #46: rows carry their scan
}

async function listBodyOf(store: Store, f: FilterState, tier: Tier, sampleKey: string): Promise<MarketsResponse | null> {
  // fav=1 with its topics ("Your topics" pill): the API has no user context, so the flag is only a marker here (it filters
  // nothing; t=<ids> is the filter). For Free Best bets it asks for the first-screen fallback (freeFlagsPage).
  const fallback = !!f.favorites_only && !!f.topics?.length;
  if (f.favorites_only) f = { ...f, favorites_only: undefined };
  const live = can(tier, "live_data");
  const page = live ? marketsPage(store, f) : f.view === "flags" ? freeFlagsPage(store, f, sampleKey, fallback) : marketsPage(store, { ...f, page: 1 });
  if (live && f.page > Math.max(1, page.pages)) return null;
  if (!live) return gateMarkets(page, tier, page.free_daily === undefined ? undefined : page.rows.length);   // Free stays 15 min behind; its Best bets are the day's sample
  if (!repriceOn()) return gateMarkets(page, tier);
  const want = tierOf(f);
  // Best bets drops bets that lost their edge or tier; All markets keeps every row (a lost edge only clears its flag)
  const keep = f.view === "flags" && !(f.strict_tier && honestList(store.meta)) ? (t: "best" | "edge") => want === "all" || t === want : undefined;
  const priced = await repricePage(page, ctxOf(store), keep, quoteSource());
  // T-288: the count is the scan's (lib/data/counts), the same on every page, reload and surface. Live prices can hide
  // a card on this page that lost its edge, but they price only this page, so they don't move the one count.
  return gateMarkets(f.view === "flags" ? { ...priced, total: page.total, total_groups: page.total_groups } : priced, tier);
}

/** K1: the home list as Kalshi bets (lib/data/kalshi-home.ts), same filters, sort, pagination and Free sample as the Polymarket list, over
 *  the Kalshi bets store. Prices are Kalshi's own, so no live re-pricing runs (that reads Polymarket's order books). null = a paid page
 *  past the last one; undefined = no Kalshi data (switch off or nothing crawled): the caller serves the Polymarket list. Callers check
 *  canBeta(me, "kalshi") first. `share: false`: always from this server's own bets (the prerendered front page, rebuilt behind the visitor).
 *  `sample`: Free's places go to different games, among the bets it says yes to (freeTopRows); such a list is never shared. */
/** What Kalshi's bets can be put in order of. They carry no return and no day they were opened. */
const KALSHI_ORDERS: ReadonlySet<string> = new Set(["pays", "volume", "closes", "win_prob"]);
const NEXT_PAGES = 3;   // pages looked at past one that live prices emptied
export async function kalshiListBody(storeOrLoad: Store | (() => Promise<Store>), f: FilterState, tier: Tier, sampleKey: string, allow?: () => Promise<boolean>, t?: StepTimer, share = true, sample?: SampleTest): Promise<MarketsResponse | null | undefined> {
  const fallback = !!f.favorites_only && !!f.topics?.length;
  // Without the filters this list ignores: the browser's requests carry one (vd=, its Best bets default) that the page's own first list and the lists
  // made ready after each scan (lib/data/warm.ts) don't, so no sport tap or tab count ever found a ready one in the shared cache (Dec 26).
  const q: FilterState = { ...f, ...HONEST_IGNORES, view: "flags", strict_tier: true, us: false, venue: "all", favorites_only: undefined };
  const live = can(tier, "live_data");
  // A payout typed ("5x", "3x+") is the range asked for, unless one is picked. It was read and then lost to the ranges set below and by Free's list: the
  // search said "Pays ~5x" over bets that pay 1.5x (Dec 30)
  const read = q.q ? readSearch(q.q, { tz: q.tz }) : undefined, asked = q.pays_min === undefined && q.pays_max === undefined ? read : undefined;
  // So was an order typed: "biggest payout", "most popular" and "closing soon" kept the likeliest first, under a pill that said otherwise (Dec 30)
  const order = read?.sort && KALSHI_ORDERS.has(read.sort.key) ? read.sort : undefined;
  if (order && q.sort.key === BY_CHANCE.key && q.sort.dir === BY_CHANCE.dir) q.sort = order;
  const range = (r?: [number, number]) => ({ pays_min: live ? Math.max(RANGES[0].min, r?.[0] ?? 0) : r?.[0], pays_max: r && Number.isFinite(r[1]) ? r[1] : undefined });
  if (asked?.pays) Object.assign(q, range(asked.pays));
  // A bet paying under 1.1x is never shown here (atLivePrices below), so it is left out before a price ladder is folded to its likeliest bet: "bitcoin"
  // kept only the 99% "$38,000 or above", which was then dropped, and Today said no bet was open (Dec 29). Free asks for each range by itself.
  if (live) q.pays_min = Math.max(RANGES[0].min, q.pays_min ?? 0);
  // A list is the same for everyone on the plan with the same query (Free: the top 3 of each range, nothing per visitor), so a fresh server takes
  // it from the shared cache (lib/data/shared-page.ts) rather than building every Kalshi bet first. Free is kept under its own key, made only from
  // the Free view: neither plan can ever read the other's page. Dec 23: only paid lists were shared, so a Free page on a fresh server waited for the build.
  // The Polymarket store (its fair chances) is loaded only when this server builds the Kalshi bets: a shared page needs nothing loaded
  const store = () => (typeof storeOrLoad === "function" ? storeOrLoad() : Promise.resolve(storeOrLoad));
  const work = async (f = q) => {
    const s = await store();
    const ks = await getKalshiHomeStore(live || isFreeView(s) ? s : freeView(s));
    if (!ks) return null;
    const list = (f: FilterState) => (live ? marketsPage(ks, f) : freeFlagsPage(ks, f, sampleKey, fallback, true, sample));
    let page = list(f);
    // nothing pays that: what pays near it, else what the rest of the search finds, and it says so
    if (asked?.pays && !page.total) {
      const wider = relax(asked, "pays")!, any = { ...asked, pays: undefined, chips: asked.chips.filter((c) => c.kind !== "pays") };
      const bare = asked.chips.filter((c) => c.kind === "pays").reduce(removeChip, f.q!);
      for (const p of [wider, any]) {
        const next = list({ ...f, ...range(p.pays), q: p === any ? bare || undefined : f.q });
        if (next.total) return { page: { ...next, search: { chips: asked.chips, relaxed: relaxedNote(asked, p) } }, scanned_at: ks.meta.scanned_at };
      }
    }
    // "knicks -3.5" before Kalshi opens their spreads said nothing matched, with their next game open (All bets shows it): the search without the number, and it says so.
    // Not when that bet is open and only outside the payout range picked: "tre jones over 14.5" must not turn into the opposite bet (Dec 29)
    const bare = f.q && !page.total ? withoutNumber(f.q, f.tz) : undefined, anyRange = { ...f, page: 1, pays_min: undefined, pays_max: undefined };
    const near = bare && !list(anyRange).total ? list({ ...f, q: bare }) : undefined;
    if (near?.total) page = { ...near, search: { chips: page.search?.chips ?? [], relaxed: `No bet in this list matches “${f.q!.trim()}” right now. Showing “${bare}” instead.` } };
    return { page, scanned_at: ks.meta.scanned_at };
  };
  const shared = share && !sample && !q.ids ? await sharedKalshiPage(q, () => work(), live ? "" : fallback ? "free-spares-topics" : "free-spares") : await work();
  t?.mark("kalshi");   // Kalshi's numbers are the same for every plan: no Free banding, no Free delay (docs/03 Kalshi bets)
  if (!shared) return undefined;
  let { page } = shared;
  const { scanned_at: scannedAt } = shared;
  t?.mark("list");
  if (live && q.page > Math.max(1, page.pages)) return null;
  // A shared page is up to SHARED_PAGE_MAX_AGE_S old and was right when it was made: a game that has started since is no bet any more (Dec 26)
  const stillOpen = (p: MarketsResponse): MarketsResponse => {
    const rows = p.rows.filter((r) => openOnly([r.market], nowFor({ meta: { scanned_at: scannedAt } as Store["meta"] })).length > 0);
    return rows.length === p.rows.length ? p : { ...p, rows, total: Math.max(rows.length, p.total - (p.rows.length - rows.length)) };
  };
  const held = page.rows.length;
  page = stillOpen(page);
  // Kalshi's live BUY prices for the rows on this page (one batched call, 10 s cache); a failure keeps the crawled price (xvenue.at says how old)
  const atLivePrices = async (from: MarketsResponse["rows"]) => {
    const all = [...from, ...from.flatMap((r) => r.next ?? [])].map((r) => r.market);
    const quotes = await liveQuotes(all.map(kalshiTickerOf), { allow, since: readAt(all) });
    const atLive = <R extends { market: StoreMarket; side: Row["side"] }>(r: R): R => {
      const lq = quotes.get(kalshiTickerOf(r.market));
      if (!lq) return r;
      const market = withLiveAsks(r.market, lq.yes, lq.no, lq.at);
      return { ...r, market, side: market.sides.find((s) => s.side_index === r.side.side_index) ?? r.side };
    };
    // The list picked its rows at the crawled price; a live price can move a bet out of the range it was listed in (Dec 10: a 1.09x bet among
    // "most likely to win", where every bet pays at least 1.1x). A row is shown only where its live payout belongs.
    // Audit round 2 (Dec 12): the range test reads the payout the card prints (two decimals), so "pays 1.50x" is never in the 1.1-1.5x
    // tab; the chance filter is checked again (with no sportsbook chance a bet's chance is its ask, which the live price moved); and the
    // page is sorted again, so a live price never leaves 52% above 54% under "most likely".
    const given: Pick<FilterState, "pays_min" | "pays_max"> = asked?.pays && page.search?.relaxed ? {} : q;   // nothing pays what was typed: these are other bets
    const lo = Math.max(RANGES[0].min, given.pays_min ?? 0), hi = given.pays_max;
    const cLo = q.win_prob_min ?? 0, cHi = q.win_prob_max;
    const belongs = (r: Pick<Row, "market" | "side">) => {
      const p = rangePays(r.market, r.side);
      if (p === null) return false;
      const c = chanceP(r.market, r.side);
      return p >= lo && (hi === undefined || p < hi) && c >= cLo && (cHi === undefined || c <= cHi);
    };
    // a price ladder's bet that left the range gives its place to the ladder's next one (lib/data/honest.ts), so the ladder doesn't vanish with it
    const rows = from.flatMap((r) => {
      const now = atLive(r);
      if (belongs(now)) return [now];
      const next = r.next && atLive({ ...r, ...r.next });
      return next && belongs(next) ? [next] : [];
    });
    return live ? [...rows].sort(homeOrder(q, false)) : rows;
  };
  let rows = page.rows;
  if (held && liveQuotesOn()) {
    if (rows.length) rows = await atLivePrices(rows);
    // A paid page can lose every bet that way (likeliest first is the edge of the range): it said "2 bets" over nothing (Dec 25). The next page
    // that still has bets is served instead, under its own number, so "Show more" goes on from there.
    for (let n = 0; live && !rows.length && page.page < page.pages && n < NEXT_PAGES; n++) {
      const want = { ...q, page: page.page + 1 };
      const next = share ? await sharedKalshiPage(want, () => work(want), "") : await work(want);
      if (!next || next.scanned_at !== scannedAt || !next.page.rows.length) break;   // another scan's page 2 is not this list's
      page = stillOpen(next.page);
      rows = await atLivePrices(page.rows);
    }
    if (live && page.pages <= 1) page = { ...page, total: rows.length };   // the whole list is here, so it is counted as it is
    t?.mark("prices");
  }
  if (!live) rows = freeTrim(rows, q, sample);   // always, live prices or not: the page carries spares that Free must not get
  // "best nba bets" said "Best return first" and "good bets" "Return 10%+": neither is known of these bets, so no pill says it (Dec 30)
  const search = page.search && { ...page.search, chips: page.search.chips.filter((c) => c.kind !== "return" && (c.kind !== "sort" || q.sort.key === order?.key)) };
  return { ...page, ...(search ? { search } : {}), rows: rows.map(({ next: _next, ...r }) => r), scanned_at: scannedAt, honest: true };
}

const sampleKeyOf = (req: Request, me: Me) => (me.user?.id ? `u:${me.user.id}` : `ip:${clientIp(req)}`);

const emptyFacets = (): MarketsResponse["facets"] => ({ categories: {}, topics: {}, market_types: {}, periods: {}, verdicts: {}, pays: {}, chance: {}, roi: {}, closes_h: [] });

/** Is a filter on that is not one of these (their names in a link)? */
function otherFilters(f: FilterState, known: readonly string[]): boolean {
  const extra = serialize(f);
  for (const k of known) extra.delete(k);
  return extra.size > 0;
}

/** Kalshi's bets are loaded. Allowed but not there (the file didn't load): ?ven=kalshi answered an empty list, which is where the menu's All bets
 *  leads (Jan 1); then it is the normal list, as with Kalshi off. */
const haveKalshi = async () => ((await getKalshiIndex())?.rows.length ?? 0) > 0;

/** The Kalshi part of a list response. DATA_CLOCK=scan pins "now" to the scan, like the Polymarket closed-market filter.
 *  Beside Polymarket rows (venue=all) it is the top 5 matches; alone (venue=kalshi) it is a full page. Prices are Kalshi's live ones, asked for
 *  in one go like the home list's; `allow` is the visitor's own limit on that. No answer keeps the crawled price. */
async function kalshiPage(f: FilterState, store: Store, allow: () => Promise<boolean>): Promise<MarketsResponse["kalshi"]> {
  const alone = f.venue === "kalshi";
  if (!alone && otherFilters(f, KALSHI_KEYS)) return undefined;   // beside the Polymarket rows: a filter Kalshi's rows can't be checked against hides them
  const ix = await getKalshiIndex();
  if (!ix) return undefined;
  const now = process.env.DATA_CLOCK === "scan" ? store.meta.scanned_at : undefined;
  const page = searchKalshi(ix, { q: f.q, topics: f.topics, categories: f.categories, page: alone ? f.page : 1, page_size: alone ? f.page_size : 5, tz: f.tz, filter: f, counts: alone }, now);   // counts: the Topic menu lists topics by their counts: without any it opened empty (Dec 27)
  if (!kalshiDataEnabled()) return page;
  // which of these rows open on Kismet: the same rule as the bet's page (kalshiBetMarket), asked for this page's rows only
  const scanned = Math.floor(ix.fetchedAt), tuples = new Map<string, (typeof ix.rows)[number]>(), want = new Set(page.rows.map((r) => r.ticker));
  for (const t of ix.rows) if (want.has(t[0])) tuples.set(t[0], t);
  const quotes = page.rows.length && liveQuotesOn() ? await liveQuotes([...want], { allow, waitMs: LIST_WAIT_MS, since: scanned }) : null;
  const rows = page.rows.map((r) => {
    const t = tuples.get(r.ticker)!, q = quotes?.get(r.ticker), row = q ? rowAtAsk(r, t, q.yes, q.at) : r;
    return kalshiBetMarket(t, new Map(), scanned, undefined, false, feeMultOf(ix, t)) ? { ...row, has_page: true as const } : row;
  });
  if (!quotes || !kalshiFiltered(f)) return { ...page, rows };
  // a live price can move a bet out of the payout or chance asked for: it is shown only where its price now belongs, as on Today
  const kept = rows.filter((r) => kalshiKeeps(r, f, now ?? Date.now() / 1000));
  return { ...page, rows: kept, total: page.pages === 1 ? kept.length : page.total };
}

/** F3 fix: open Polymarket markets the model does not price, matching q or the topic filters (top 10 + the total), beside
 *  the priced rows. Only on a page-1 "all venues" search or topic browse; never in the Best bets views. */
async function unpricedPage(f: FilterState, store: Store): Promise<MarketsResponse["unpriced"]> {
  if (f.venue === "kalshi" || f.page !== 1 || !(f.q?.trim() || f.topics?.length || f.categories?.length)) return undefined;
  // The index has no price, chance, payout or edge, so any filter on those (or on time, volume, spread, my lists...) can't
  // be applied to it: with one on, the strip is hidden rather than showing rows the user filtered out.
  if (otherFilters(f, ["q", "t", "c", "ven", "pg", "ps", "s", "g", "view", "tz", "xc"])) return undefined;
  const ix = await getPolymarketIndex();
  if (!ix) return undefined;
  const page = searchUnpriced(ix, store.byId, { q: f.q, topics: f.topics, categories: f.categories, excludeCategories: f.exclude_categories }, process.env.DATA_CLOCK === "scan" ? store.meta.scanned_at : undefined);
  return page.total ? page : undefined;
}

/** GET /api/markets and /api/flags. Free: first page only (top 10 rows), exact numbers as ranges (docs/08 LIMITS);
 *  Best bets are the day's sample (freeSample). Paid: a page past the last one is refused (docs/15 § pagination cap). */
export const listRoute = (req: Request, view?: "flags") =>
  withTier(req, "markets", async (store, tier, me) => {
    const f = { ...parse(new URL(req.url).searchParams), ...(view ? { view } : {}) };
    const live = can(tier, "live_data");
    // F3: Kalshi rows (no model chance: never flags) come from their own index, behind the same permission as /api/kalshi.
    const kalshiHome = view === "flags" && f.venue === "kalshi" && canBeta(me, "kalshi");   // K1 (read before the line below resets ven=kalshi on the Best bets view)
    const kalshiOk = !view && canBeta(me, "kalshi");
    if (f.venue === "kalshi" && (!kalshiOk || (!view && !(await haveKalshi())))) f.venue = "all";   // an old ?ven=kalshi link with Kalshi off: the normal list, not an error
    const allow = async () => !(await rateLimit("book", clientKey(req, me.user?.id)));   // a real Kalshi request counts like the home list's
    if (f.venue === "kalshi" && !view) {
      const refused = await rateLimit(live ? "pages" : "list_free", clientKey(req, me.user?.id));   // no Polymarket page below to count it
      if (refused) return refused;
      const kalshi = await kalshiPage(f, store, allow);
      return Response.json({ total: 0, page: 1, page_size: f.page_size, pages: 1, rows: [], facets: emptyFacets(), scanned_at: store.meta.scanned_at, kalshi });
    }
    if (kalshiHome) f.venue = "all";   // K1: the Kalshi list answered in kalshiEarly below; here there was no Kalshi data: the Polymarket list
    if (live && f.page > 1) {
      const refused = await rateLimit("pages", clientKey(req, me.user?.id));   // max 50 pages a minute
      if (refused) return refused;
    }
    if (!live) {
      const refused = await rateLimit("list_free", clientKey(req, me.user?.id));   // RT-03: 30 a minute
      if (refused) return refused;
    }
    const [body, kalshi] = await Promise.all([   // side by side: Kalshi's prices never hold up the list
      listBody(store, f, tier, sampleKeyOf(req, me)),
      kalshiOk && f.venue === "all" && f.q?.trim() ? kalshiPage(f, store, allow) : undefined,
    ]);
    if (!body) return Response.json({ error: "page is past the last page" }, { status: 400 });
    const over = live ? null : await rowBudget(req, me.user?.id, body.rows.map((r) => r.market.id));   // RT-03
    if (over) return over;
    await noteRows(req, me.user?.id, body.rows.length);
    const unpriced = view ? undefined : await unpricedPage(f, store);
    return Response.json({ ...body, ...(kalshi ? { kalshi } : {}), ...(unpriced ? { unpriced } : {}) });
  }, { early: view === "flags" ? (tier, me, t, store) => kalshiEarly(req, tier, me, t, store) : undefined });

/** K1: the home list as Kalshi bets (switch on only), answered before the bet data loads. Marc, Dec 11 (a filter tap: 1.9 s loading
 *  data the list did not use): a paid list another server already worked out comes from the shared cache with nothing loaded here.
 *  undefined = not a Kalshi list, or no Kalshi data (the route goes on to the Polymarket list). */
async function kalshiEarly(req: Request, tier: Tier, me: Me, t: StepTimer, store: () => Promise<Store>): Promise<Response | undefined> {
  const f: FilterState = { ...parse(new URL(req.url).searchParams), view: "flags" };
  if (f.venue !== "kalshi" || !canBeta(me, "kalshi")) return undefined;
  const live = can(tier, "live_data");
  const refused = live && f.page <= 1 ? null : await rateLimit(live ? "pages" : "list_free", clientKey(req, me.user?.id));   // as the Polymarket list
  if (refused) return refused;
  t.mark("rest");
  const kb = await kalshiListBody(store, f, tier, sampleKeyOf(req, me), async () => !(await rateLimit("book", clientKey(req, me.user?.id))), t);   // a real Kalshi request counts like /api/combos/kalshi's
  if (kb === null) return Response.json({ error: "page is past the last page" }, { status: 400 });
  if (!kb) return undefined;
  const over = live ? null : await rowBudget(req, me.user?.id, kb.rows.map((r) => r.market.id));
  if (over) return over;
  await noteRows(req, me.user?.id, kb.rows.length);
  return Response.json(kb);
}

/** Best bets page 1 for the first server paint (docs/19 P6): the same body /api/flags returns for this URL (same
 *  store, gate, Free sample and live prices), so the page needs no client fetch and the headline count matches the
 *  cards. Counts against the same `markets` rate limit and Free row budget as a page load (pageStore / pageBudget).
 *  undefined when it can't match the browser's query (fav/wl resolve on the device), when refused, or on any
 *  failure: the browser then fetches /api/flags as before. */
/** P6: the server-rendered first page for a screener URL (same body as /api/flags or /api/markets), so the cards ship
 *  with the HTML and no protected fetch (BotID challenge) runs on a plain page load. Best bets also gets its
 *  "Closing soon" strip. undefined (the client fetches as before) for "Mine" filters, which resolve in the browser,
 *  or on any error. Free page loads count every row shown against the row budget, like the API. */
export async function firstPage(params: URLSearchParams, view: "flags" | "markets", t?: StepTimer): Promise<{ main: MarketsResponse; soon?: MarketsResponse; scanned_at: number } | undefined> {
  if (params.has("wl")) return undefined;
  if (wantsSavedTopics(params)) {   // F5: "Your topics" without ids (an old link, onboarding): resolve them here, like a bare /bets
    const uid = (await getMe()).user?.id;   // the profile decides; the cookie is only a hint
    const favorites = uid ? await profileTopics(uid) : [];
    if (!favorites.length) return undefined;
    params = new URLSearchParams(params);
    params.set("t", favorites.join(","));
  }
  try {
    const ctx = await pageCtx();
    const tierStore = async () => { const s = await ctx.store(); return can(ctx.tier, "exact_edge") ? s : freeView(s); };
    const kalshiOk = view === "markets" && canBeta(ctx.me, "kalshi");
    const f = parse(params);   // fav=1 is only the pill (and the Free first-screen fallback marker); t=<ids> is the filter
    const kalshiHome = view === "flags" && canBeta(ctx.me, "kalshi") && (f.venue === "kalshi" || (!params.has("ven") && kalshiHomeDefault()));   // K1: read before the next line resets ven=kalshi on the Best bets view
    if (f.venue === "kalshi" && (!kalshiOk || !(await haveKalshi()))) f.venue = "all";   // Kalshi off: ignore the param, like /api/markets
    const key = sampleKeyOf(ctx.req, ctx.me);
    const allow = async () => !(await rateLimit("book", clientKey(ctx.req, ctx.me.user?.id)));
    // K1: with Kalshi on, a bare home (no ven in the URL) and ven=kalshi are Kalshi bets, like the client's default (components/screener/BestBets).
    // Marc, Dec 11: asked before the bet data loads, so a list another server already worked out needs no data load here at all
    if (kalshiHome) {
      const main = await kalshiListBody(tierStore, { ...f, view: "flags", venue: "kalshi", page: 1 }, ctx.tier, key, allow, t);
      if (main === null) return undefined;
      if (main) {
        await pageBudget(ctx, main.rows.map((r) => r.market.id));
        t?.mark("budget");
        return { main, scanned_at: main.scanned_at ?? (await ctx.store()).meta.scanned_at };
      }
    }
    const store = await tierStore();
    t?.mark("data");
    if (kalshiOk && f.venue === "kalshi") {   // the Kalshi page ships with the HTML too
      const kalshi = await kalshiPage(f, store, allow);
      if (!kalshi) return undefined;
      const main: MarketsResponse = { total: 0, page: 1, page_size: f.page_size, pages: 1, rows: [], facets: emptyFacets(), scanned_at: store.meta.scanned_at, kalshi };
      return { main, scanned_at: store.meta.scanned_at };
    }
    const state = view === "flags"
      ? { ...f, view: "flags" as const, verdicts: params.has("vd") ? f.verdicts : BEST_BETS_VERDICTS, page: 1 }
      : { ...f, page: can(ctx.tier, "live_data") ? f.page : 1 };
    // All bets keeps its page in the address: page 3 loaded again, or a link to it, opened page 1 (Dec 28). It counts against the same limit as Next.
    if (state.page > 1 && (await rateLimit("pages", clientKey(ctx.req, ctx.me.user?.id)))) return undefined;
    const [asked, soon, kalshi] = await Promise.all([
      listBody(store, state, ctx.tier, key),
      view === "flags" ? listBody(store, { ...state, ...CLOSING_SOON } as FilterState, ctx.tier, key) : undefined,
      // F3: a direct load of /markets?q=word carries the "Also on Kalshi" matches, as /api/markets does
      kalshiOk && f.venue === "all" && f.q?.trim() ? kalshiPage(f, store, allow) : undefined,
    ]);
    const main = asked ?? (state.page > 1 ? await listBody(store, { ...state, page: 1 }, ctx.tier, key) : null);   // past the last page (the list got shorter): the first
    t?.mark("list");
    if (!main) return undefined;
    await pageBudget(ctx, [...main.rows, ...(soon?.rows ?? [])].map((r) => r.market.id));
    t?.mark("budget");
    const unpriced = view === "markets" ? await unpricedPage(f, store) : undefined;
    return { main: { ...main, ...(kalshi ? { kalshi } : {}), ...(unpriced ? { unpriced } : {}) }, soon: soon ?? undefined, scanned_at: store.meta.scanned_at };   // the scan this tier sees, like /api/meta
  } catch {
    return undefined;
  }
}
