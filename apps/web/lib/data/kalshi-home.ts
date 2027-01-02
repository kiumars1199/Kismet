// K1 (owner, Dec 5): the home "Most likely" list made of Kalshi bets (server only; the browser never gets kalshi_index.json).
// Every open Kalshi market with a live ask is turned into the same Market shape the Polymarket list uses (two sides, Yes and No), so
// the one filter / sort / paginate / Free-sample path (lib/filters/apply.ts, lib/data/respond.ts) runs over it unchanged: Sport or
// topic, Multiplier, Date, highest chance first. Nothing is a second loader: the rows come from getKalshiIndex (the same 120 s cache
// as /api/markets?venue=kalshi), the fee is lib/kalshiHome.ts kalshiFee, the link is the index's own kalshi.com URL.
// Behind KALSHI_DATA_PERMISSION=true only (Kalshi's Developer Agreement): with it off nothing here runs and no Kalshi row exists.
import { ladderNumbers, ladderSteps } from "./honest";
import { sharedFlag } from "./shared-page";
import { isFreeView, wholeFairProb } from "./gate";
import { canBeta } from "@/lib/beta";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { KALSHI_ID_PREFIX, kalshiFee, kalshiPays, kalshiTickerOf } from "@/lib/kalshiHome";
import type { KalshiFairFile, Market, Side, SideFair, ScanMeta, StoreMarket } from "@/lib/types";
import { kalshiPageUrl } from "@/lib/trade/urls";
import { READY_AFTER_MS, buildStore, buildStoreAsync, getKalshiFair, getKalshiIndex, keepAlive, type Store } from "./store";
import { feeMultOf, type KalshiIndex } from "./kalshi-index";
import { gameCode, kalshiGameKey } from "@/lib/kalshiGame";

type Tuple = KalshiIndex["rows"][number];
const CATEGORIES = new Set(["sports", "crypto", "politics", "finance", "culture", "weather", "tech", "geopolitics"]);
const round4 = (x: number) => Math.round(x * 10_000) / 10_000;

// THE PAYOUT RULE (owner, Dec 6; docs/launch/decisions.md): a Kalshi row's payout is the one Kalshi's app shows, AFTER its fee:
// 1 / (ask + 0.07 x ask x (1 - ask)), from lib/kalshiHome.ts kalshiFee / kalshiPays (66c -> 1.48x). The ask is Kalshi's own BUY price:
// yes_ask for Yes, no_ask for No (the crawl has only the Yes ask and bid, so a No ask is 1 - the Yes bid there; a live quote reads no_ask
// itself). Never last price, mid or bid.

/** One side of a Kalshi bet at Kalshi's ask (dollars; null = no live ask, a price of 1 that pays nothing so no range or sort picks it).
 *  side.fee is Kalshi's per-contract fee, so every payout the list code reads (betQuote: 1 / (ask + fee)) is the after-fee payout Kalshi
 *  shows; the fee, that payout and the quote time also ride in side.xvenue. side.edge stays the chance gap against the ask alone. */
export function kalshiSide(i: 0 | 1, outcome: string, ask: number | null, fair: SideFair | undefined, ticker: string, url: string, at: number, feeMult?: number): Side {
  const a = ask === null ? 1 : ask;
  const p = ask === null ? 0 : fair?.prob ?? a;
  const fee = ask === null ? 0 : kalshiFee(a, feeMult);
  return {
    side_index: i, outcome, ask: a, mid: a, fee, win_prob: p, win_prob_low: p, edge: ask === null ? 0 : p - a, edge_low: ask === null ? 0 : p - a,
    roi_pct: ask === null ? 0 : ((p - a) / a) * 100, model_level: "all", model_neff: 0, model_events: 0,
    ...(fair ? { fair } : {}),
    ...(ask === null ? {} : { xvenue: { venue: "kalshi" as const, ticker, ask: a, fee, mult: round4(kalshiPays(a, feeMult) ?? 0), url, at } }),
  };
}

/** The same row with Kalshi's live asks (dollars, from a quote Kalshi answered). null = Kalshi has no seller on that side right now: the
 *  side has no price (never the crawled one, which no longer exists on Kalshi; audit, Dec 12). `at` = unix s of the live read. */
export function withLiveAsks<T extends Market>(m: T, yes: number | null, no: number | null, at: number): T {
  const ticker = m.kalshi_ticker ?? m.id;
  const sides = m.sides.map((s, i) => kalshiSide(s.side_index, s.outcome, i === 0 ? yes : no, s.fair, ticker, m.url, at, m.fee_mult)) as [Side, Side];
  const best = sides[1].win_prob > sides[0].win_prob ? sides[1] : sides[0];
  return { ...m, sides, best };
}

/** Sharp-sportsbook fair chances of Polymarket sides that are matched to a Kalshi market (side.xvenue + side.fair), by Kalshi ticker. */
type FairHit = { ask: number; fair: SideFair; side?: "yes" | "no" };
export function fairByTicker(markets: readonly Pick<Market, "sides">[]): Map<string, FairHit[]> {
  const out = new Map<string, FairHit[]>();
  for (const m of markets) {
    for (const s of m.sides) {
      if (!s.xvenue || !s.fair || !Number.isFinite(s.fair.prob)) continue;
      const list = out.get(s.xvenue.ticker);
      const hit: FairHit = { ask: s.xvenue.ask, fair: s.fair, ...(s.xvenue.side ? { side: s.xvenue.side } : {}) };
      if (list) list.push(hit);
      else out.set(s.xvenue.ticker, [hit]);
    }
  }
  return out;
}

/** The matched side's fair chance for each of a Kalshi market's two sides. The engine says which side a match is (xvenue.side, audit round 2:
 *  guessing swapped the two on a near 50/50 market after a 1-cent move). Older output without it: the side whose price is nearer the
 *  match's Kalshi ask (within 10 points: a quote can have moved). */
function fairFor(hits: FairHit[] | undefined, yesAsk: number | null, noAsk: number | null): [SideFair | undefined, SideFair | undefined] {
  const out: [SideFair | undefined, SideFair | undefined] = [undefined, undefined];
  if (!hits) return out;
  const best: [number, number] = [0.1 + 1e-9, 0.1 + 1e-9];
  const known = hits.filter((h) => h.side);
  for (const h of known) { const i = h.side === "yes" ? 0 : 1; if (!out[i]) out[i] = h.fair; }
  for (const h of hits) {
    if (h.side) continue;
    const d: [number, number] = [yesAsk === null ? Infinity : Math.abs(h.ask - yesAsk), noAsk === null ? Infinity : Math.abs(h.ask - noAsk)];
    const i = d[0] <= d[1] ? 0 : 1;
    if (!known.some((k) => (k.side === "yes" ? 0 : 1) === i) && d[i]! < best[i]!) { best[i] = d[i]!; out[i] = h.fair; }
  }
  return out;
}

/** The sharp-sportsbook fair chance written for this ticker itself (output/kalshi_fair.json): Yes is side 0, No is side 1. A side whose game
 *  started (start <= now) or whose snapshot is older than the file's max_age_s is dropped. `start` is not part of SideFair and is stripped. */
export function directFair(file: KalshiFairFile | undefined, ticker: string, now: number): [SideFair | undefined, SideFair | undefined] {
  const row = file?.rows[ticker];
  const pick = (s: NonNullable<typeof row>["yes"]): SideFair | undefined =>
    s && Number.isFinite(s.prob) && s.prob > 0 && s.prob < 1 && s.start > now && now - s.at <= file!.max_age_s
      ? { prob: s.prob, source: "sharp", books: s.books, at: s.at } : undefined;
  return row ? [pick(row.yes), pick(row.no)] : [undefined, undefined];
}

/** A topic's category, niche and tags, worked out once per topic (a few hundred topics for 160k Kalshi markets). The tags array is shared
 *  by every market of the topic and never changed. */
const topicMemo = new Map<string, { category: Market["category"]; niche: string; tags: string[] }>();
function topicParts(topic: string) {
  let hit = topicMemo.get(topic);
  if (!hit) {
    const parts = topic.split(".");
    hit = { category: (CATEGORIES.has(parts[0]!) ? parts[0] : "other") as Market["category"], niche: parts[1] ?? parts[0]!, tags: [...new Set(parts)] };
    if (topicMemo.size > 5000) topicMemo.clear();
    topicMemo.set(topic, hit);
  }
  return hit;
}

const horizonOf = (h: number): Market["horizon_h"] => (h <= 1 ? 1 : h <= 6 ? 6 : h <= 24 ? 24 : h <= 72 ? 72 : 168);

/** The gap between Kalshi's buy and sell price, in dollars. Nobody offering on one side is a price of 0 or 100 there, not a gap of nothing: one seller
 *  asked 54 cents for each of a dozen S&P ranges that last sold for 1 cent, with no buyer, and Today listed them all at a 54% chance (Jan 1). */
const quoteGap = (yesBid: number | null, yesAsk: number | null): number => Math.max(0, ((yesAsk || 100) - (yesBid ?? 0)) / 100);

/** One Kalshi market as a two-sided Market row, or null when neither side has a live ask in 1 to 99 cents that pays at least 1.1x or the
 *  market is closed or its game has started (at `scanned`, unix s; `keepStarted` is for the detail page, which says so). Side 0 = Yes (bought at Kalshi's Yes ask), side 1 = No (bought at 1 - Kalshi's Yes bid). */
export function kalshiBetMarket(t: Tuple, fairs: Map<string, FairHit[]>, scanned: number, direct?: KalshiFairFile, keepStarted = false, feeMult?: number): Market | null {
  const [ticker, title, subtitle, topic, series, yesBid, yesAsk, , volume, closeEpoch] = t;
  const start = t[10] ?? null;   // estimated game start (unix s); old index files have no 11th element
  if (closeEpoch === null || closeEpoch <= scanned || !title.trim()) return null;
  if (!keepStarted && start !== null && start <= scanned) return null;   // Kismet lists bets before the game only: in play is never a bet
  // the crawl: cents, tenths where Kalshi quotes sub-cent prices (4.5 = 0.045, Dec 12); No ask = 1 - the Yes bid
  const yes = yesAsk !== null && yesAsk > 0 && yesAsk < 100 ? Math.round(yesAsk * 10) / 1000 : null;
  const no = yesBid !== null && yesBid > 0 && yesBid < 100 ? Math.round((100 - yesBid) * 10) / 1000 : null;
  if (!((kalshiPays(yes, feeMult) ?? 0) >= 1.1 || (kalshiPays(no, feeMult) ?? 0) >= 1.1)) return null;
  // The ticker's own sharp-book chance first; with none, the matched Polymarket side's (nearest price).
  const d = directFair(direct, ticker, scanned);
  const [yesFair, noFair] = d[0] || d[1] ? d : fairFor(fairs.get(ticker), yes, no);
  const label = subtitle.trim();
  const url = kalshiPageUrl(series, ticker);   // the game's own page when the ticker names one, else the series page
  const sides: [Side, Side] = [
    kalshiSide(0, label || "Yes", yes, yesFair, ticker, url, scanned, feeMult), kalshiSide(1, label ? `Not ${label}` : "No", no, noFair, ticker, url, scanned, feeMult),
  ];
  const best = sides[1].win_prob > sides[0].win_prob ? sides[1] : sides[0];
  const { category, niche, tags } = topicParts(topic);
  // A game's market stays open on Kalshi for days after it is played (its close_time is a settlement deadline), so "closes today" and the
  // day on the card read the game's start when the crawl knows it (Marc, Dec 8: soccer + Today showed nothing on a Champions League night).
  // A game under way (its own page and My list only) keeps its start too: with Kalshi's deadline, two days on, My list called it "Open" and its page
  // "Closed Thu 7:00 PM" on the Tuesday it was played (Jan 2). A tournament under way is no game: its real close.
  const when = start !== null && start < closeEpoch && (start > scanned || gameCode(kalshiGameKey({ kalshi_ticker: ticker })) !== null) ? start : closeEpoch;
  const hours = (when - scanned) / 3600;
  const eventTicker = ticker.includes("-") ? ticker.slice(0, ticker.lastIndexOf("-")) : ticker;
  return {
    id: `${KALSHI_ID_PREFIX}${ticker}`, question: title, event: title, event_id: `${KALSHI_ID_PREFIX}${eventTicker}`, slug: ticker.toLowerCase(), url,
    tokens: ["", ""], category, niche, market_type: "yes/no", tags,
    hours_to_close: hours, closes_at: when, horizon_h: horizonOf(hours),
    volume, liquidity: 0, spread: quoteGap(yesBid, yesAsk),
    validated: false, backtest: null, sides, best, kalshi_ticker: ticker,
    ...(start !== null ? { starts_at: start } : {}),
    ...(feeMult === undefined ? {} : { fee_mult: feeMult }),
  };
}

const WINNER_SERIES = /^KX[A-Z0-9]+(GAME|MATCH|FIGHT)-/;
/** The most the two asks of one bet may differ. A third result (a draw) is worth more than this in any game where it can really happen. */
const TWIN_GAP = 0.05;
/** A two-team game is two Kalshi markets, "A" and "B", so every bet on it is listed twice: "B not to win" is "A to win" (Dec 22: all 157 open
 *  NCAA, NFL and NBA games; the landing showed both as two of its three bets). Marks each No side with the team whose Yes it equals, and the
 *  list keeps one (lib/data/honest.ts). Never soccer, where a draw is a third result, and never prices that disagree. */
export function markTwins(markets: Market[]): void {
  const events = new Map<string, Market[]>();
  for (const m of markets) {
    if (!WINNER_SERIES.test(m.kalshi_ticker ?? "") || m.niche === "soccer") continue;
    const e = events.get(m.event_id);
    if (e) e.push(m); else events.set(m.event_id, [m]);
  }
  for (const [a, b] of [...events.values()].filter((e) => e.length === 2).flatMap(([x, y]) => [[x!, y!], [y!, x!]] as const)) {
    const no = a.sides[1], yes = b.sides[0];
    if (a.question === b.question && no.xvenue && yes.xvenue && a.sides[0].outcome !== yes.outcome && Math.abs(no.ask - yes.ask) <= TWIN_GAP) no.twin = yes.outcome;
  }
}

/** Every Kalshi bet as the store the list code reads. meta.tiers.best = 0 puts the list on the honest path (ranked by the chance shown,
 *  nothing called a pick); the scan time is the Kalshi crawl's, so "Updated N min ago" is Kalshi's own age. */
export function buildKalshiHomeStore(ix: KalshiIndex, base: Pick<Store, "markets" | "meta" | "model" | "backtest">, direct?: KalshiFairFile): Store {
  const fairs = fairByTicker(base.markets);
  const scanned = Math.floor(ix.fetchedAt);
  const markets: Market[] = [];
  for (const t of ix.rows) {
    const m = kalshiBetMarket(t, fairs, scanned, direct, false, feeMultOf(ix, t));
    if (m) markets.push(m);
  }
  markTwins(markets);
  const store = kalshiStoreOf(markets, scanned, base);
  ladderNumbers(store.markets);   // the list's ladder bookkeeping, worked out with the build (in the background) rather than on a tap
  return store;
}

function kalshiRaw(markets: Market[], scanned: number, base: Pick<Store, "meta" | "model" | "backtest">): Parameters<typeof buildStore>[0] {
  const meta: ScanMeta = { instance: "kismet", platform: "kalshi", scanned_at: scanned, model_half_life_days: null, markets_scanned: markets.length, flags: 0, tiers: { best: 0, edge: 0 }, rule: base.meta.rule };
  return { markets: { meta, markets }, flags: { meta, flags: [] }, model: base.model, backtest: base.backtest, owned: true };
}
const kalshiStoreOf = (markets: Market[], scanned: number, base: Pick<Store, "meta" | "model" | "backtest">): Store => buildStore(kalshiRaw(markets, scanned, base));

/** Rows worked out between two pauses of the build below. */
const BUILD_CHUNK = 4000;
const pause = () => new Promise<void>((resolve) => setImmediate(resolve));

/** The same store as buildKalshiHomeStore, built in slices with a pause between them. Marc, Dec 10: a fresh server spent 4 s building
 *  the Kalshi bets in one go, and every other request on it (a filter tap's rate-limit check: 5.7 s) waited behind the build. */
export async function buildKalshiHomeStoreAsync(ix: KalshiIndex, base: Pick<Store, "markets" | "meta" | "model" | "backtest">, direct?: KalshiFairFile): Promise<Store> {
  const fairs = fairByTicker(base.markets);
  const scanned = Math.floor(ix.fetchedAt);
  const markets: Market[] = [];
  const rows = ix.rows;
  for (let i = 0; i < rows.length; i++) {
    const m = kalshiBetMarket(rows[i]!, fairs, scanned, direct, false, feeMultOf(ix, rows[i]!));
    if (m) markets.push(m);
    if ((i + 1) % BUILD_CHUNK === 0) await pause();
  }
  markTwins(markets);
  await pause();
  const store = await buildStoreAsync(kalshiRaw(markets, scanned, base));
  await pause();
  for (const steps = ladderSteps(store.markets); !steps.next().done;) await pause();
  return store;
}

/** kalshi_fair.json as a Free view's Kalshi build reads it: every chance a whole percent, as Free sees a matched Polymarket side's fair
 *  (lib/data/gate.ts rangeSide). Without it a Free Kalshi row carried the file's exact chance and, from it, the exact edge and return
 *  (paywall audit, Dec 12). One copy per file object. */
const freeFairs = new WeakMap<KalshiFairFile, KalshiFairFile>();
export function freeKalshiFair(file: KalshiFairFile): KalshiFairFile {
  let f = freeFairs.get(file);
  if (!f) {
    const side = <S extends { prob: number }>(x: S | undefined): S | undefined => (x && Number.isFinite(x.prob) ? { ...x, prob: wholeFairProb(x.prob) } : x);
    const rows: KalshiFairFile["rows"] = {};
    for (const [t, r] of Object.entries(file.rows)) rows[t] = { ...(r.yes ? { yes: side(r.yes) } : {}), ...(r.no ? { no: side(r.no) } : {}) };
    freeFairs.set(file, (f = { ...file, rows }));
  }
  return f;
}

// Built once per (Kalshi index, Polymarket store) pair: the index is cached 120 s and so is each store, so a request rebuilds nothing.
const built = new WeakMap<KalshiIndex, WeakMap<Store, { fair: KalshiFairFile; store: Store }>>();

/** The Kalshi bets store for `store`'s scan (its fair chances), or undefined when the switch is off or there is no Kalshi data. */
export async function getKalshiHomeStore(store: Store): Promise<Store | undefined> {
  if (!kalshiDataEnabled()) return undefined;
  const ix = await getKalshiIndex();
  if (!ix || !ix.rows.length) return undefined;
  const fair = await getKalshiFair();   // never throws; empty without the file. The same object until its 120 s cache refreshes
  let per = built.get(ix);
  if (!per) built.set(ix, (per = new WeakMap()));
  let hit = per.get(store);
  // The last build is kept per lane: a Free view's build (delayed scan, whole-percent chances) is never served to a paid plan, nor a paid
  // build to Free (audit, Dec 12: one module-wide "last build" handed either to the other, depending on which request came first)
  const free = isFreeView(store);
  const lane = lanes[free ? "free" : "live"];
  const direct = free ? freeKalshiFair(fair) : fair;   // what the build reads; `fair` stays the cache key
  if (!hit || hit.fair !== fair) {
    // Marc, Dec 8 (a range took 15-20 s): a new scan, crawl or fair file used to rebuild every Kalshi bet on the request that noticed it.
    // With a build in hand (at most one refresh old), answer with it and build the new one in the background (in slices: Dec 10).
    if (lane.lastBuilt) {
      const answer = lane.lastBuilt.store;
      if (!lane.rebuilding) {
        lane.rebuilding = true;
        const p = per;
        keepAlive(buildKalshiHomeStoreAsync(ix, store, direct)
          .then((s) => { const next = { fair, store: s }; p.set(store, next); lane.lastBuilt = next;
            // Dec 26: the first search after each refresh waited for the new list's search index, so it is made ready here, in slices. Only once the new
            // list is in place, so the old one and its index can go first. Jan 1: also where nobody has searched yet, or the first person to do so waited 1.6 s.
            return s.prepareSearch();
          })
          .catch((e) => console.warn(`[kalshi-home] rebuild failed: ${(e as Error).message}`))
          .finally(() => { lane.rebuilding = false; }));
      }
      return answer.markets.length ? answer : undefined;
    }
    // A fresh server's first build: the requests that arrive meanwhile (same lane) wait for the same one instead of each building their own
    const p = per;
    lane.firstBuild ??= buildKalshiHomeStoreAsync(ix, store, direct)
      .then((s) => {
        const h = { fair, store: s };
        p.set(store, h);
        // the first search too, once the visitor who loaded the list has their answer (as lib/data/store.ts readyLater)
        keepAlive(new Promise((r) => setTimeout(r, READY_AFTER_MS)).then(() => (lane.lastBuilt === h ? s.prepareSearch() : undefined)));
        return h;
      })
      .finally(() => { lane.firstBuild = undefined; });
    hit = await lane.firstBuild;
  }
  lane.lastBuilt = hit;
  return hit.store.markets.length ? hit.store : undefined;
}
/** One Kalshi bet as the full build has it (same chance, same fields), and the crawl's time. A server that has not built the list yet builds this
 *  bet's own event only: opening one bet from a link or a card used to wait for all ~160k (2-4 s, Dec 23). undefined: switch off or no data. */
export async function getKalshiBet(store: Store, id: string): Promise<{ market: StoreMarket | undefined; scanned: number } | undefined> {
  if (!kalshiDataEnabled()) return undefined;
  const ix = await getKalshiIndex();
  if (!ix || !ix.rows.length) return undefined;
  if (lanes[isFreeView(store) ? "free" : "live"].lastBuilt) {
    const ks = await getKalshiHomeStore(store);
    return ks && { market: ks.byId.get(id), scanned: ks.meta.scanned_at };
  }
  const scanned = Math.floor(ix.fetchedAt);
  const ticker = kalshiTickerOf({ id });
  const event = ticker.includes("-") ? `${ticker.slice(0, ticker.lastIndexOf("-"))}-` : ticker;
  const rows = ix.rows.filter((r) => r[0].startsWith(event));   // its event: the two sides of a game mark each other (markTwins)
  if (!rows.some((r) => r[0] === ticker)) return { market: undefined, scanned };
  const fair = await getKalshiFair();
  const one = buildKalshiHomeStore({ ...ix, rows }, store, isFreeView(store) ? freeKalshiFair(fair) : fair);
  return { market: one.byId.get(id), scanned };
}

type Lane = { lastBuilt?: { fair: KalshiFairFile; store: Store }; rebuilding: boolean; firstBuild?: Promise<{ fair: KalshiFairFile; store: Store }> };
const newLanes = (): Record<"live" | "free", Lane> => ({ live: { rebuilding: false }, free: { rebuilding: false } });
let lanes = newLanes();
/** Tests: forget the last build. */
export function _resetKalshiHome() { lanes = newLanes(); }

/** Start loading what a Kalshi bet needs (index and fair chances) without waiting: called before the store loads, so a fresh server reads
 *  them side by side instead of one after the other. Both share their in-flight load and never throw. */
export function preloadKalshi(): void {
  if (!kalshiDataEnabled()) return;
  void getKalshiIndex();
  void getKalshiFair();
}

/** Does the home list Kalshi bets for this visitor: the switch is on for them (canBeta) and a crawl is loaded. The page passes it to
 *  BestBets, so the venue switch and the default only exist when there is something behind them. */
export async function kalshiHomeOn(me: Parameters<typeof canBeta>[0]): Promise<boolean> {
  if (!canBeta(me, "kalshi")) return false;
  // Marc, Dec 11 (a page load spent 2.5 s here): loading the whole Kalshi index on a fresh server only to answer "is there one".
  // Every server shares the answer (lib/data/shared-page.ts); the server that works it out loads the index, as before.
  return sharedFlag("kalshi-on", async () => {
    if (!(await getKalshiIndex())?.rows.length) throw new Error("no Kalshi data");   // never kept: it is this server that couldn't read it (Jan 2)
    return true;
  }).catch(() => false);
}
