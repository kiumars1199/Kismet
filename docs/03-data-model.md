# 03 · Data model

Three layers: **engine output** (read-only JSON), **topic taxonomy** (how markets are grouped
and filtered), **user data** (Supabase tables).

## 1. Engine output → `apps/web/lib/types.ts`

```ts
// output/markets.json
export interface MarketsFile { meta: ScanMeta; markets: Market[] }
// output/flags.json  (flags = Market + execution + best.realistic_edge)
export interface FlagsFile { meta: ScanMeta; flags: Flag[] }

export interface ScanMeta {
  instance: string;               // "kismet" (config/demo.json; display name on /status is fixed: "Kismet engine")
  platform: "polymarket" | "kalshi";
  scanned_at: number;             // unix seconds
  model_half_life_days: number | null;   // null = no decay
  markets_scanned: number;
  flags: number;
  verdicts?: Record<Verdict, number>;
  tiers?: { best: number; edge: number };   // docs/18 §2: flag count per tier; `flags` = best + edge. flags.json keeps the engine count; in counts.json, top*.json and the served /api/meta `best` is the Best bets list length (web count, lib/data/counts.ts)
  rule: { min_edge: number; confidence_z: number; price_range: [number, number]; max_lift?: number | null };   // max_lift: engine/model.py cap_longshots (null = off; absent = 0.35)
  // Polymarket US coverage of this scan (absent before the US venue shipped; ok=false when the US fetch failed)
  // native = US-only markets scored directly (engine/us_native.py, behind US_NATIVE_SCAN; 0 when off)
  us?: { ok: boolean; markets: number; matched: number; best_on_us: number; best_us_edge: number; native?: number };
  odds_budget?: { month: string | null; used: number | null; limit: number; key: boolean; last_error?: string | null; fair?: { started?: number | null; finished?: number | null; ok?: boolean | null; error?: string | null; leagues?: Record<string, string> | null } | null };   // fair (Dec 5): the last `engine fair` run, unix s, its key-scrubbed URL-free error, and per league why it did or didn't call OddsPapi (fresh / waiting after a failure / failed: ... / budget: ... / ok: N games / no key). last_error (Dec 5): why the latest failed league made no OddsPapi request, key-scrubbed, URLs cut, <=120 chars, null when none. M6: OddsPapi requests this month (engine/scan.odds_budget); key = a key is configured, never the key itself
  capped?: number;               // Best bets moved to Edge by max_best_per_event (engine/scan.cap_per_event)
}

export type Category = "sports" | "crypto" | "politics" | "finance" | "culture"
                     | "weather" | "tech" | "geopolitics" | "other";
export type MarketType = "moneyline" | "spreads" | "totals" | "props" | "yes/no" | "multi-outcome";
export type ModelLevel = "all" | "cat" | "niche" | "nmt";   // nmt = niche + market type

export interface Side {
  side_index: 0 | 1;
  outcome: string;          // "Yes", "No", "Lakers", "Over", ...
  ask: number;              // what a market buy pays now (0-1)
  mid: number;              // (bid+ask)/2 for this side
  fee: number;              // Polymarket taker fee per share at the ask
  win_prob: number;         // model estimate of the true win chance
  win_prob_low: number;     // pessimistic estimate (80% one-sided)
  edge: number;             // win_prob - ask - fee   (per $1 payout share)
  edge_low: number;         // win_prob_low - ask - fee
  roi_pct: number;          // edge / (ask + fee) * 100
  model_level: ModelLevel;
  model_neff: number;       // effective independent sample behind the estimate
  model_events: number;     // distinct past events behind the estimate
  realistic_edge?: number | null;   // flags only: what similar predicted edges actually earned
  fair?: { prob: number; source: "sharp"; books: number; at: number }  // matched sports sides only: sharp-sportsbook fair chance (0-1, vig removed), books priced, snapshot unix s; engine/fair/attach.py
  xvenue?: { venue: "kalshi"; ticker: string; ask: number; fee: number; mult: number; url: string; at: number; side?: "yes" | "no" }  // side: which side of the Kalshi market this is (missing in output written before Dec 12). Matched sports sides only: the same bet on Kalshi (same game within 15 min, market type and line; engine/match/cross.py): Kalshi's ask (0-1), its standard taker fee per share, mult = 1/(ask+fee) the payout per $1 after the fee, quote unix s; read from output/xvenue.json by engine/match/xattach.py, only while under 15 min old
  twin?: string;            // Kalshi winner bets, set by the web app (lib/data/kalshi-home.ts markTwins): the other team's name when this No side is the same bet as that team's Yes; lists show one
  ranges?: { roi_pct: [lo|null, hi|null]; edge: [lo|null, hi|null] }  // API only, Free tier: return/edge as bands
                                    // ("+5–10%", "2–5¢"); numeric fields then hold the band's low end, win_prob floored to 5%
}

export interface Market {
  id: string;               // Polymarket market id
  question: string;
  event: string; event_id: string; slug: string; url: string; image?: string | null;
  tokens: [string, string]; // CLOB token ids, index = side_index
  category: Category;
  niche: string;            // nfl | nba | cfb | soccer | tennis | esports | nhl | weather | bitcoin | ...
  market_type: MarketType;
  tags: string[];           // raw Polymarket tag slugs (used for sub-niche filters, see §2)
  hours_to_close: number; closes_at: number; horizon_h: 1 | 6 | 24 | 72 | 168;
  volume: number; liquidity: number; spread: number;
  volume_24h: number | null;  // Gamma `volume24hr` (USD traded in the last 24 h); null if Gamma omits it
  created_at: number | null;  // Gamma `createdAt` as unix seconds; null if missing/unparseable
  competitive: number;        // abs(mid - 0.5) of the market mid; identical for both sides (side 1 mid = 1 - side 0 mid). 0 = coin flip
  validated: boolean;       // category AND horizon made money in the walk-forward test
  backtest: { flags: number; pnl_cents: number; t: number } | null;   // category record
  sides: Side[];
  best: Side;               // the side with the higher edge
  // T-02 (engine) adds these; absent today. Filters treat missing as "no value", never invent one.
  volume_24h?: number; created_at?: number; competitive?: number; ask_size?: number; bid_size?: number;
  // docs/16 §3 market matching (engine job kalshi_match, not built yet). Set only when confidence >= 0.9.
  kalshi_ticker?: string | null;  // e.g. "KXHIGHCHI-26NOV17-B56.5"; drives "Open on Kalshi" + paper Trade ticket
  kalshi_match_conf?: number;     // 0..1
  // F4: the Kalshi ticker the venue matcher paired with this market (from venues.json, same side, this scan's snapshot; set with
  // `venues`). For link lookups only: it is NOT kalshi_ticker, which makes Kalshi the market's bet venue.
  kalshi_unavailable?: true;   // Kalshi lists it but its snapshot is filtered out by age or delay for this store: "Not available right now"
  kalshi_matched_ticker?: string;
  market_slug?: string;     // Gamma market slug (event slug is `slug`)
  us?: UsQuote | null;      // Polymarket US twin; absent on scans before it shipped
  // "us" = a US-only market scored at US prices (engine/us_native.py): id "us-<US id>", event_id "us:<US event id>",
  // slug = US event slug, market_slug = US market slug, url = its polymarket.us/event page, tokens ["", ""]
  // (no CLOB book; the US book is read server-side). Absent = a Polymarket (international) market.
  venue?: "us";
  // F4: the same outcome (the side `best`) on each venue it is listed on, built when the store loads: Polymarket and
  // Polymarket US from this row itself (best.ask/fee, us.ask/fee: the numbers its card shows, so block and card cannot
  // disagree), Kalshi from output/venues.json (same side only). Absent = listed on one venue only.
  venues?: VenueQuote[];
}
// F4: one venue's price for the market's best side. `url` = the venue's plain market page (the "How to bet this" deep links
// of F6 reuse it, so the name is stable). multiplier = 1 / (price + fee) with that venue's own fee; Kalshi's is its standard taker
// fee worked for a $100 order (engine/venues.py: C = floor(100/P), total fee round_up_to_cent(0.07 x C x P x (1 - P)), per contract = total / C;
// the same for everyone; some Kalshi markets use another multiplier).
// null = none known (an older venues.json): the UI shows the % only and that venue never wins "Pays most here".
// at = unix s of the data (the scan for Polymarket/US, the Kalshi crawl for Kalshi); conf = Kalshi match score 0..1. Both
// are the basis shown under "Where these prices come from".
export interface VenueQuote {
  venue: "polymarket" | "us" | "kalshi";
  price: number | null;       // 0..1; null = listed, no price
  multiplier: number | null;
  url: string;
  at?: number;
  conf?: number;
}
// F14, output/history.json (side file, `python -m engine history`, uploaded with kalshi.json): the price history behind the
// drawer chart. One series per flag row, for the best side's token (Polymarket CLOB batch-prices-history, 60 min fidelity),
// downsampled to <= 200 points (dt grows in whole hours to fit) and capped at 90 days. Empty buckets carry the previous
// price, so the first and last values are the real ones. Served by GET /api/markets/<id>/history as { id, side,
// interval_s, venue: "Polymarket", points: [{ t, p }] } (p 0..1; points [] = "No price history yet"). Polymarket only:
// Polymarket US and Kalshi have no history here; the chart says "Prices from Polymarket, every <interval>".
// Coverage: history.json holds the Best bets rows only; for any other market the store holds, the route fetches its best
// side's series live from Polymarket's public CLOB the first time (<= 200 points, <= 90 days, 10 min in-memory cache, one
// request in flight per market, 3 s timeout; `source: "live"`, else `"file"`). The response also carries `as_of` (unix s of
// the latest point). The tier's delay applies: points newer than the scan the tier's store is from are cut, so Free's chart
// is never fresher than its numbers. No series / failed fetch / US-native row = points [], "No price history for this market yet".
export interface HistorySeries {
  side: 0 | 1;
  t0: number;                // unix s of the first point
  dt: number;                // seconds between points (a whole number of hours)
  p: number[];               // price in per-mille (0..1000)
}
export interface HistoryFile {
  meta: { generated_at: number; interval_s: number; max_points: number; max_days: number; n: number; source: "Polymarket" };
  series: Record<string, HistorySeries>;
}
// output/venues.json (side file, written by `python -m engine kalshi` after the crawl). Only markets on 2+ venues. Kalshi
// matches need hard gates (category, close within 48 h, same numbers, side name in Kalshi's label) and a score >= 0.9; no
// match = not listed. `kalshi_ticker` is copied onto Market.kalshi_matched_ticker (link lookups), NOT onto Market.kalshi_ticker
// (that would switch the bet button to Kalshi). `side` = the side the Kalshi price is for; the web drops it when the market's best side differs.
// Delay: the file keeps its last 2 snapshots in `prev`; a store (Free's is a scan or more behind) takes the newest
// snapshot whose Kalshi crawl (meta.kalshi_fetched_at) is not newer than its own scan, and none over 3 h older.
export interface VenuesSnapshot {
  meta: { n: number; kalshi: boolean; generated_at: number; kalshi_fetched_at?: number };
  venues: Record<string, { venues: VenueQuote[]; side?: 0 | 1; kalshi_ticker?: string; kalshi_match_conf?: number }>;
}
export interface VenuesFile extends VenuesSnapshot { prev?: VenuesSnapshot[] }
// Polymarket US (docs/research/polymarket-us.md): the best side priced on the CFTC-regulated US venue, the only
// Polymarket US users can trade. null = not listed on Polymarket US. ask/fee/edge null = listed, no live book.
export interface UsQuote {
  slug: string;             // US market slug
  url: string;              // https://polymarket.us/event/<US event slug> (/market/<slug> redirects to the home page)
  side: 0 | 1;              // US side bought: 0 = the US market's first outcome (long), 1 = the other (short)
  ask: number | null; fee: number | null;   // US ask for this side; fee = feeCoefficient (0.095) * ask * (1 - ask)
  edge: number | null;      // best.win_prob - ask - fee at US prices
  roi_pct: number | null;
}

export type Verdict = "worth it" | "thin" | "not worth it" | "no sellers" | "no book";
export interface StakeRow { stake_usd: number; filled_usd: number; shares: number;
  avg_price: number; edge: number; expected_profit_usd: number; roi_pct: number }
export interface Execution {
  book_ok: boolean; best_bid: number | null; best_ask: number; book_mid: number;
  spread: number; spread_cost: number; fee_at_ask: number;
  gross_edge: number;       // win_prob - mid
  net_edge: number;         // win_prob - ask - fee
  // API only, Free tier (T-44): retention, capacity_usd, limit_price, limit_edge omitted and stakes = [].
  retention?: number;       // net_edge / gross_edge
  capacity_usd?: number;    // $ you can buy before edge < min_edge
  stakes: StakeRow[];       // $25, $100, $500, $1000
  limit_price?: number; limit_edge?: number;
  verdict: Verdict; warning?: string;
  ask_size?: number | null; // shares at the best ask of the best side's book (scan only, not part of check())
  bid_size?: number | null; // shares at the best bid; null when that side of the book is empty or no book
}
export interface Flag extends Market { execution: Execution; tier?: "best" | "edge" }  // docs/18 §2; missing = "best"
```

API only (T-cov2): every market row the web serves carries `has_edge: boolean`, the one "has an edge" rule
(`apps/web/lib/data/edge.ts`): tier `best`, price check `worth it` or `thin`, open. Best bets, All markets cards, Combos,
Parlays, Check (`CheckResponse.has_edge`, the checked side only) and Search all read it. Tier `edge` rows show as
"lower confidence" and never as an edge. The store gives every flag row a `tier`, so a row without one is not a flag
(markets.json rows carry a price check of their own). After live re-pricing the field is recomputed (tiers only drop).

```ts
// output/events.json  (written by scan; slug = Polymarket event URL slug)
// market_ids: every scored market of the event (same ids as markets.json); flag_ids ⊆ market_ids
export type EventsFile = Record<string, { event_id: string; event: string; market_ids: string[]; flag_ids: string[] }>;
```

```ts
// output/ledger.jsonl  (F-29; one JSON object per line; scan appends, `python -m engine grade` fills results)
// A row is added the first time a market/side is flagged, and again when re-flagged at a lower ask.
export interface LedgerEntry {
  id: string; side_index: 0 | 1; outcome: string; question: string;
  category: Category; niche: string;
  ask: number; fee: number; win_prob: number; edge: number;   // best side at flag time
  verdict: Verdict; flagged_at: number;                       // unix seconds
  closes_at: number; token: string | null;                    // side's CLOB token (for closing price)
  // set by the grader once the market resolved; absent = still open
  result?: "won" | "lost"; pnl?: number;                      // (won ? 1 : 0) - ask - fee, per $1 share
  closing_price?: number | null;  // last CLOB price of this side at or before close - 1 h,
                                  // close = min(closedTime, endDate, gameStartTime); null if no history
  clv?: number | null;            // closing_price - ask
  graded_at?: number;
  event_id?: string;              // rows logged after the US venue shipped
  // Polymarket US price when the bet was listed there (pipeline/venue_us.py); graded at US price and fee
  us_slug?: string; us_side?: 0 | 1; us_ask?: number; us_fee?: number; us_edge?: number | null;
  us_result?: "won" | "lost"; us_pnl?: number; us_settled_by?: "us" | "intl";
  venue?: "us";                  // US-only market (token null): graded from US settlement only, result/pnl = us_result/us_pnl
}
// output/kalshi_record.json (pipeline/kalshi_record.py, Dec 24): how Today's Kalshi games did. Shares are 0-1; `ret` is per $1 staked, after the fee.
export interface KalshiRecordFigures { n: number; won: number | null; said: number | null; ret: number | null }   // null when n is 0
export interface KalshiRecordFile {
  meta: { updated_at: number; since: number | null; waiting: number; no_result: number };   // since: unix s of the first game written down
  all: KalshiRecordFigures;
  bands: (KalshiRecordFigures & { lo: number; hi: number })[];   // by the price written down, in percent
  recent: { ticker: string; title: string; pick: string; topic: string; ask: number; start: number; won: boolean }[];   // newest first, at most 12
}

// output/ledger_summary.json  (written by the grader)
export interface LedgerStats { entries: number; graded: number; wins: number; losses: number;
  avg_pnl: number | null; avg_clv: number | null;
  roi_pct?: number | null;            // total profit / total staked (ask + fee), %
  events?: number;                    // distinct events among graded bets (the honest sample size)
  avg_pnl_by_event?: number | null;  // each event's bets averaged, then events averaged equally
  avg_win_prob?: number | null }     // mean win chance shown for the graded bets (compare with wins ÷ graded)
export interface LedgerSummary extends LedgerStats {
  by_category: Record<string, LedgerStats>; updated_at: number;
  first?: LedgerStats;      // one row per market and side (re-flags at a better ask not counted twice)
  us?: LedgerStats & { by_category: Record<string, LedgerStats> };   // US-listed bets, at US price and fee
  intl_only?: LedgerStats;  // bets US users could not place
  // Picks (each bet once) vs one random other bet logged per new pick at the same payout (output/control.jsonl),
  // keyed by band ("<1.5x", "1.5-2x", "2-3x", "3-5x", "5-10x", "10x+") and "all". Paired: `picks` holds only picks
  // that have a comparison bet (control row pick_id), so both sides cover the same scans. The honest claim:
  // "beats another bet at the multiplier you wanted anyway".
  vs_same_payout?: Record<string, { picks: PayoutStats; others: PayoutStats }>;
}
export interface PayoutStats { entries: number; graded: number; wins: number; avg_pnl: number | null;
  roi_pct: number | null; events: number }
```

`model.json` (curves for charts): `nodes[]` with `level, horizon_h, key, market_type, n, neff, events,
win_prob_at_price: {"0.05": 0.03, ..., "0.95": 0.97}`, plus the fit `theta` (5) and `cov` (5×5), and top-level `knots`
(engine/model.py basis). The web server uses the fit to recompute a side's win chance at a live price (lib/reprice.ts);
it never leaves the server.
`backtest.json`: `results[half_life]` with `taker, maker, taker_tight_spread, baseline_all_bets_taker,
by_category, by_horizon, edge_buckets, folds[]` and `chosen_half_life_days`.
Added by docs/18: `results[hl].by_pays[tier][band]` (tier `best|edge`; band `<1.5x, 1.5-2x, 2-3x, 3-5x, 5-10x, 10x+`;
fields `flags, win_rate, predicted_win_rate, roi_pct, t_stat`), and top-level `combos["2"|"3"]` =
`{combos, win_rate, predicted_win_rate, avg_pays, roi_pct, t_stat}` (random cross-event combos of tier-"best" bets
that closed the same day; Q = product of leg chances, price = product of all-in leg costs, ROI per $ staked).
`by_pays` bands use pays = 1 / price at the snapshot; cost includes fee and half the live spread.
Tier "edge" in the backtest = edge ≥ 2¢ after fee and spread, price ≥ `edge_tier.price_min` (0.03), model node
neff ≥ `edge_tier.min_neff` (40), not tier "best" (no order book in history, so the live-book rule is scan-only).
Also top-level `tested_bets` (every bet scored out of sample across all folds) and `folds` (52 weekly).
Nov 21 (Q on #6): optional top-level `even_weeks`, the same walk-forward test on a history sampled evenly over
the year (`data/even`, written by `python -m engine backtest-even` to `output/backtest_even.json`, weekly on Railway).
Same shape as a whole `backtest.json` run (`results`, `chosen_half_life_days`, `combos`, `tested_bets`, `folds`,
`test_days`, `data`, `ran_at`) plus `sample = {days, window_days, per_window, per_niche_month}`. When present the web
store serves it AS the backtest (`lib/data/model.ts headlineBacktest`), so every headline, table and card reads one
run; the production-history run stays reachable as `concentrated` for the method note.
Dec 1 (model audit, `docs/launch/model-audit.md`): top-level `embargo_days` (training stops this many days before
each fold, so no outcome after a 168h test bet's entry is learned) and `tradable` (`null` when off, else the config
block plus `rows`, `of`): only history rows whose segment had a tight live book are scored, charged that segment's
mean half-spread. Segments come from config `tradable.segments` (pinned `"niche|type|horizon"` → mean half-spread,
provenance in `segments_source`) or, without it, from the last `spreads.json`. A backtest whose `results` validate
nothing means **no picks**: no Best bets and no tier "edge" (the scan no longer falls back to "unvalidated" once a
backtest has run). With `tradable` configured, a `backtest.json` lacking `tradable.of` (old rule) counts as run and
validating nothing, so the gate holds from the first scan after deploy. `spreads.json` adds `"niche|type|horizon"` keys
(`n, median, p75, mean, p90`; quoted markets priced 5-95¢) beside the existing `"niche|type"` keys (`n, median, p75`).
`flags.json` holds both tiers, Best bets first; `ledger.jsonl` records tier "best" only.

A zod schema mirrors these types; the data layer validates `meta` and a 1% sample of rows on load
and logs (does not crash) on mismatch.

### Precomputed files: `top.json`, `top-<category>.json`, `counts.json` (T-295, docs/OVERHAUL.md §C)
Written by `engine/precompute.py` after every scan, next to `markets.json` (additive; the full files stay the source of
truth). `scan_keeping_prev`, `ops/upload.py` and `refresh.yml` keep `top-prev.json` / `top-prev2.json` and
`counts-prev.json` / `counts-prev2.json` like `flags.json`, so the Free delay holds on these too. The web reads them
first for the landing page and /about (`apps/web/lib/data/top.ts`) and falls back to `markets.json` + `flags.json` when
a file is missing, unreadable, or its scan is over an hour old (an older publisher that doesn't write them).

- `top.json`: the Best bets list at scan time: `flags.json` rows with tier `best`, price check `worth it` or `thin`,
  best side `win_prob >= 0.4`, `closes_at > scanned_at`; sorted by `best.roi_pct` desc, then `closes_at` asc, then `id`.
  Rows are ApiRow-shaped with exact numbers (the server gates them for Free exactly as for the full store, and re-runs
  the page's own query on them, so the file only needs to be a superset of what a Best bets view built from it shows).
- `top-<category>.json`: the same rows for one category; written only for categories with rows (not rotated).
- `counts.json`: counts at scan time. Pages that list bets count from `top.json` rows at the request clock instead
  (`lib/data/counts.ts`), so one page never mixes the two.
- `teasers.json` (T-hydr3): `{"meta": {"scanned_at"}, "rows": {<market id>: [question, event, category, closes_at, price, price_outcome, event_id]}}`,
  one compact row per market (price = side 0 mid), ~200 KB gzipped. A signed-out `/m/<id>` (and the signup bet line, share
  card) needs only these fields; reading this instead of the ~35 MB store (and the Free delay's `*-prev` copies) takes the
  cold first byte from seconds to well under one (`apps/web/lib/data/teasers.ts`). Rotated to `teasers-prev.json` /
  `teasers-prev2.json` with the scan; the web picks the newest copy at least the Free delay old and falls back to the full
  store when the file is missing, malformed, empty or over an hour old. No row for the id = a finished bet. `event_id` (Dec 23)
  lets a signed-out `/event/<id>` do the same; a file written before it has none, and the event page then reads the store.

```ts
export interface TopRow { market: Flag; side: Side }   // side = market.best
export interface TopQuery { view: "flags"; tier: "best"; verdicts: Verdict[]; win_prob_min: number; sort: "roi desc"; category?: Category }
export interface TopFile { meta: ScanMeta; query: TopQuery; total: number; rows: TopRow[] }
export interface CountsFile {
  scanned_at: number; markets_scanned: number;
  meta: ScanMeta;                                       // flags.json meta (rule, instance, verdicts): /track-record reads the rule
  flags: number;                                        // flags.json rows, both tiers
  tiers: Record<FlagTier, number>;
  verdicts: Partial<Record<Verdict, number>>;
  best_bets: { total: number; sections: Record<"worth it" | "thin", number>; by_category: Partial<Record<Category, number>> };
}
```

### `version.json` (bucket only; written by `ops/upload.py`, read by `lib/data/store.ts` `getVersion`)
The bucket's manifest, uploaded last on every publish (after `flags.json`), and again after each `--only` side file.
Servers read it (under 2 KB, at most every 15 s) before any other file and skip a download when they already hold that
hash; a file it doesn't list, or no manifest at all, downloads as before. A copy is re-downloaded after 30 min anyway.
```ts
interface Version {
  scanned_at: number;               // flags.json meta.scanned_at of the last main publish
  files: Record<string, string>;    // object name → first 16 hex of sha256 over the plain (not gzipped) bytes
}                                   // the -prev / -prev2 copies inherit their source's hash when they rotate
```

### `kalshi.json` (optional; only when `KALSHI_DATA_PERMISSION=true`, docs/16 §2, docs/18 §5)
Written by the scan step (`pipeline/fetch_kalshi.py`) from Kalshi's public market-data API. Missing file = feature off.
Every row is Kalshi's data and is shown with a "Kalshi" credit and a link to kalshi.com. Prices are cents: whole cents, or tenths of a cent where Kalshi quotes sub-cent prices (4.5 = 0.045 dollars; Dec 12)
(`null` = no quote on that side); `legs_product_cents` may carry two decimals.
Kalshi lists its Combos (multivariate markets) publicly (`GET /markets?mve_filter=only`, legs in `mve_selected_legs`),
but in our sample none carried a resting ask (Kalshi's RFQ endpoints need a member key), so `price_basis` says which number a combo has: Kalshi's own quote
(`kalshi_quote`) or only the product of its legs' own Kalshi asks (`legs_product`; `null` when legs share an event).

Since Nov 2026 the fetch crawls every open event (`GET /events?status=open&with_nested_markets=true`, every cursor page)
within a time budget (`KALSHI_BUDGET_SEC`, default 45 s; 70% for the crawl, the rest for combos and settlements), each
stage on its own so one failing never loses the others. The budget is checked before each request and caps each request's
timeout (a per-read timeout, so a very slow trickling response can still overrun a little). A crawl cut short within 30 min
of the last complete one keeps that crawl's other (still open) markets, with a note, and `fetched_at` becomes the older time.
Each market's `topic` follows Kalshi's own event `category` and the series' sport tag (`GET /series?category=Sports`, once per
crawl); the ticker only picks the league inside that sport, and a sport with no topic of its own is `sports.other`. If that call
fails, the ticker and title decide.
Settlement lookups go least recently asked first, so unresolved tickers never block newer ones. `fetched_at` is the time of the oldest response used (a cache hit
counts at its cache time). Settlements: every market seen open is remembered (`data/kalshi_known.json`); once it is no
longer open and its close time has passed, the fetch asks for it by ticker (100 per run, oldest first) and a `result` of
`yes`/`no` makes a `settled` row (also appended to `data/kalshi_settled.jsonl`); a market with no result 30 days after its
close is dropped. Every open market crawled, slimmed to its quote fields, is written to `data/kalshi_markets.json` (not
uploaded). New fields read both of Kalshi's encodings (`*_dollars` / `*_fp` strings and the older integer cents and counts).

```ts
export interface KalshiMarket {
  ticker: string; event_ticker: string; series_ticker: string;
  title: string; subtitle: string;                       // event title, market's yes label
  topic?: string;                                        // F3: taxonomy id (lib/taxonomy.ts) from engine/kalshi_topics.py; "<category>.other" or "other" when unmapped
  yes_bid_cents: number | null; yes_ask_cents: number | null;
  no_bid_cents?: number | null; no_ask_cents?: number | null;   // added Nov 2026; optional for older files
  last_price_cents?: number | null;                      // last trade
  volume: number;                                        // contracts traded
  volume_24h?: number | null; open_interest?: number | null;   // contracts
  status?: string | null;                                // Kalshi's market status, as sent
  close_time: string | null;                             // ISO 8601
  url: string;                                           // https://kalshi.com/markets/<series ticker>
  source: "Kalshi";
}
export interface KalshiComboLeg {
  market_ticker: string; event_ticker: string; side: "yes" | "no"; title: string;
  ask_cents: number | null;                              // that side's own Kalshi ask
  url: string;
}
export interface KalshiCombo {
  ticker: string; event_ticker: string; collection_ticker: string; title: string;
  legs: KalshiComboLeg[];                                // 2–6 legs
  same_event: boolean;                                   // two legs share an event (correlated)
  kalshi_yes_bid_cents: number | null; kalshi_yes_ask_cents: number | null;   // Kalshi's combo quote, usually null
  legs_product_cents: number | null;                     // Π leg asks; null if a leg has no ask or same_event
  price_basis: "kalshi_quote" | "legs_product";
  volume: number; close_time: string | null; url: string; source: "Kalshi";
}
export interface KalshiSettled {
  ticker: string; event_ticker: string; title: string; subtitle: string;
  result: "yes" | "no";
  status: string | null;
  close_time: string | null;
  settled_seen_at: number;                               // unix s, the scan that first saw the result
  url: string; source: "Kalshi";
}
// F3, output/kalshi_index.json (side file, same permission): EVERY open market, one array per row in `meta.columns`
// order. kalshi.json keeps only the top 2,000; this one feeds search and topic filters (/api/markets?venue=kalshi).
export interface KalshiIndexFile {
  meta: { source: "Kalshi"; attribution: string; fetched_at: number; n: number; columns: string[];
          fee_mult?: Record<string, number> };   // Dec 26: series ticker -> Kalshi's fee multiplier, only where it is not 1 (0 = no fee); market ticker -> the same where one game or bet differs from its series (read first)
  rows: [ticker: string, title: string, subtitle: string, topic: string, series: string, yes_bid_cents: number | null,
         yes_ask_cents: number | null, last_price_cents: number | null, volume: number, close_epoch: number | null,
         start_ts?: number | null][];   // Dec 7: appended; files with 10 elements still parse and read as null
}
// start_ts = estimated game start, unix s (pipeline/fetch_kalshi.py `event_kickoffs`, the engine's kick-off rule): the earliest
// occurrence_datetime (else expected_expiration_time) of the event's markets minus KICKOFF_LEAD_S (3 h); an event whose ticker tail
// ("26DEC06MIADEN") matches a "KX...GAME" event takes that game's start, so a game's props share it. null = no time known.
// F3 fix, output/polymarket_index.json (engine/pm_index.py, rebuilt hourly after the scan, uploaded on its own): EVERY
// open, order-accepting, two-outcome Polymarket market, no price and no model chance. markets.json holds only the ~14-16K
// the model prices (a live bid and ask, closing 0.5 h to 10 days out); this feeds search and topic filters, shown as
// "Not priced yet" (`unpriced` in /api/markets), never flags. /api/meta counts.polymarket = priced + the rows of this
// file the scan does not price (left out for a moment on a server that is still loading this file); counts.polymarket_priced = markets.json rows. Source: Gamma GET /events/keyset.
export interface PolymarketIndexFile {
  meta: { source: "Polymarket"; fetched_at: number; n: number; columns: string[] };
  rows: [id: string, question: string, event: string, slug: string, category: string, niche: string, tags: string[],
         volume: number, close_epoch: number | null][];
}
export interface KalshiFile {
  meta: {
    source: "Kalshi"; attribution: string; fetched_at: number; api: string; n_markets: number; n_combos: number;
    // n_markets = rows in `markets` (the 2,000 with the most volume); n_markets_open = every open market crawled.
    // complete = false when the crawl stopped early (time budget, error, repeated cursor): see notes.
    n_markets_open?: number; n_events?: number; complete?: boolean; n_settled?: number; pages?: number;
    notes?: string[]; seconds?: number;
    complete_at?: number | null;   // fetched_at of the last complete crawl (a partial crawl within 30 min of it keeps its other markets)
    filled?: Record<string, number | null>;   // Nov 21: share (0-1) of kept markets with no_bid/no_ask/last price/24 h volume/open interest/status non-null; also in the scan log
  };
  markets: KalshiMarket[];
  combos: KalshiCombo[];
  settled?: KalshiSettled[];                             // results seen in the last 7 days, newest first, max 500
}
```

### kalshi_fair.json (Dec 6; side file, uploaded on its own after `engine fair`; `engine/fair/attach.py` `kalshi_rows` / `write_kalshi`)
The sharp-sportsbook fair chance of Kalshi markets that OddsPapi has, from the Kalshi rows of `fair.json`. Written only when Kalshi games were
fetched; a missing file means no direct chance (the web falls back to a matched Polymarket side's, then to Kalshi's price).
OddsPapi coverage (`pipeline/odds/oddspapi.py` `LEAGUES`): soccer, nba, nfl, nhl with fixed tournament ids, plus `cfb` (college football) and `ncaab` (men's college basketball), whose ids are resolved by name from `/v4/tournaments` at run time (cached 14 days, at most 5 per request; none found = `why` "no tournament found" and no odds request). Per-league status is `odds_budget.fair.leagues`.
```ts
interface KalshiFairFile {                       // types.ts
  generated_at: number; max_age_s: number;       // unix s; same max_age_s as fair.json
  rows: Record<string /* Kalshi ticker */, { yes?: KalshiSideFair; no?: KalshiSideFair }>;
}
type KalshiSideFair = SideFair & { start: number };   // prob 0-1 for THAT side; at = snapshot unix s; start = game start, unix s
```
Same usability rules as `Side.fair`: 0 < prob < 1, snapshot within `max_age_s`, game not started, newest snapshot wins per ticker and side.
The web (`lib/data/kalshi-home.ts` `directFair`) drops a side whose `start` has passed or whose `at` is older than `max_age_s`, and strips `start`.

### Kalshi bets on the home (K1, Dec 5; `lib/data/kalshi-home.ts`, `lib/data/kalshi-live.ts`; only with `KALSHI_DATA_PERMISSION=true`)
No type changes. Kalshi is the main platform: the home "Most likely" list is Kalshi bets (a "Kalshi | Polymarket" switch on the list,
default Kalshi, `ven=polymarket` for the other; Polymarket bets that are not on Kalshi are on the other side of the switch). Every open
Kalshi market in `kalshi_index.json` (server side only, the browser gets one page of rows) with a live ask becomes a two-sided `Market`
row (`id` = `kalshi:<ticker>`, side 0 Yes, side 1 No) so the same filters (Sport or topic, Multiplier, Date), sort (highest chance first; sports first, and who wins a game before its other bets, `homeOrder` in `lib/filters/apply.ts`),
pagination and Free sample apply. Switch off: no Kalshi row, no Kalshi wording, no Kalshi request.
- **Pre-game only (Dec 7)**: a market whose `start_ts` is at or before the scan time is never a `Market` (and is hidden from /markets search);
  `Market.starts_at?: number | null` (unix s) carries the start of the others. Its detail page (`/m/kalshi:<ticker>`) shows "This game has
  started. Kismet lists bets before the game only." and no bet button. Free sample: within a payout range, Kalshi game winners come first, then
  spreads and totals (`lib/kalshiGame.ts` `isKalshiGame`), then props, fantasy and esports; chance order inside each group.
- **The price is Kalshi's own BUY price**: `yes_ask` for Yes, `no_ask` for No, from the `*_dollars` string when present (exact, sub-cent
  allowed), else the integer cents. Never last price, mid or bid. (The crawl keeps only the Yes ask and bid, so a crawled No ask is
  1 - the Yes bid.)
- **Live, not crawled.** For the rows a page shows, the server asks Kalshi `GET /markets?tickers=a,b,...` once per page (cache 10 s per
  ticker, one request in flight per batch, 3 s timeout, rate limit `book` like `/api/combos/kalshi`). On any failure the price this server last read from Kalshi, when that is newer than the crawl; else the crawled price
  stays and the row says "Kalshi price N min old" (`side.xvenue.at` is the quote time).
- **Search and `/markets` rows too** (Dec 26): `kalshi.rows[].ask_cents` and `price_cents` are Kalshi's live Yes ask, asked for the page's rows
  the same way, `at` (unix s) says when, and an open page looks them up again every minute. Nobody selling: `ask_cents` null and `price_cents` the crawl's last trade. No answer within 0.7 s: the crawled numbers stay (a list never waits on a slow Kalshi).
- **Little on sale** (Dec 26): a Kalshi bet's own page also carries `side.xvenue.size?: number`, the contracts on sale at `ask` (Kalshi's
  `yes_ask_size_fp`; for No the Yes bid's `yes_bid_size_fp`). Under $10 worth, the page says so: the rest of a $10 bet may pay less.
- **The Parlay page's list and search too** (Dec 26, `lib/data/parlayBets.ts` `parlayAtLivePrices`): the same quotes and wait; a bet nobody sells now leaves the list.
- **Payout = after Kalshi's fee** (Dec 6, owner-verified against Kalshi's app): `1 / (ask + fee)`, fee per contract `0.07 x P x (1-P)`
  unrounded (`kalshiFee` / `kalshiPays` in `lib/kalshiHome.ts`, the one helper), times the series' own multiplier (`Market.fee_mult?: number`,
  from `kalshi_index.json` `meta.fee_mult`; absent = 1, 0 = Kalshi charges no fee). 66c is 1.48x, 91c with $10 pays $10.92; two decimals. Details
  says "Kalshi fee: about 2¢ a contract, already in the payout above." `side.fee` on these rows is that fee, so every list, range, sort,
  combo leg and parlay (product of after-fee leg payouts) reads the after-fee payout; `side.edge` stays the chance gap against the ask
  alone. The fee and after-fee multiplier also ride in `side.xvenue`. Some Kalshi series charge a different fee.
- **Chance**: "Sharp sportsbooks: N%" when the bet is matched to a Polymarket side with a sharp-sportsbook `fair` (`side.xvenue.ticker` +
  `side.fair`; Yes or No from `side.xvenue.side`, or by the nearer ask in older output without it), else "Kalshi price: N%", the ask exactly (whole percent when the ask is whole cents,
  one decimal for a sub-cent ask, 52.5%).
- **Not delayed for Free.** The 15-minute Free delay and the Free bands apply to Kismet's own numbers. A Kalshi price shown 15 minutes
  old would not match kalshi.com, so Kalshi quotes are live and exact for every plan. Free keeps its allowance (the top 3 bets of each
  payout range).
- **Detail (K2)**: tapping a Kalshi row opens `/m/kalshi:<ticker>` (server rendered, `lib/data/kalshi-detail.ts`, `components/market/KalshiDetail.tsx`; no type
  change, no browser download of the index). It looks the bet up in the Kalshi bets store, re-reads Kalshi's live quote for that one ticker
  (`liveQuotes`: same 10 s cache, `book` rate limit, 3 s timeout; on failure the crawled price and "Kalshi price N min old"), and shows for the
  chosen side (`?side=0|1`, default the likelier one) the price (the ask exactly), payout 1 / ask, the chance line, fee and after-fee payout, closing
  time, "Bet on Kalshi" with the risk note, and "Why this bet?" (where the number comes from, quote time). Same Free treatment as the list: live and
  exact, plus the Free distinct-row budget; signed out goes to login. Switch off, unknown or closed bet: 404.
- Every Kalshi row has "Bet on Kalshi" (`kalshiPageUrl`, lib/trade/urls.ts: the game's own Kalshi page for a dated ticker, else `kalshi.com/markets/<series>`), "Bet only what you can afford to lose.",
  and a "Kalshi" credit with a link.

## 2. Topic taxonomy (filters, favorite topics, presets)

Built from Kalshi's category tree (`GET /search/tags_by_categories`) and Polymarket's tags, so a
user sees the same structure whichever venue a market comes from. Three levels:
**Category → Topic → Sub-topic**. Engine fields map as shown; sub-topics come from `tags`.

| Category | Topic (`niche` or tag) | Sub-topics (tags) |
|---|---|---|
| Sports | Football: `nfl`, `cfb` | moneyline / spreads / totals / props; 1H, 1Q, team totals (from question text) |
| | Basketball: `nba` (+ `ncaab` later) | same as above |
| | Soccer: `soccer` | `premier-league`/`EPL`, `la-liga`, `bundesliga`, `ligue-1`, `ucl`, `uefa-nations-league`, `fifa-friendly`, `efl-championship`, `ere`, `concacaf-nations-league`, `la-liga-2`, `bundesliga-2` |
| | Hockey: `nhl` · Baseball: `mlb` · Tennis: `tennis` | ATP/WTA (from tags) |
| | Esports: `esports` | `counter-strike-2`, `dota-2`, `league-of-legends`, `valorant` |
| | Combat / Golf / Motorsport / Cricket | from tags `ufc`, `boxing`, `golf`, `f1`, `cricket` |
| Crypto | `bitcoin`, `ethereum`, `solana`, `xrp`, other | window: `15M`, hourly, `daily`, `weekly`; type: `up-or-down`, `hit-price`, `multi-strikes` |
| Weather & Climate | `weather` | `highest-temperature`, `lowest-temperature`, city (parsed from question), rain/snow, hurricanes |
| Finance & Economics | `finance` | `stocks`/`equities`, `stock-prices`, `earnings-calls`, `commodities` (`gold`, `silver`, `oil`), `fed`, inflation, jobs, `daily-close`, `finance-updown` |
| Politics & Elections | `politics`, `elections` | US, international, Congress, courts, Trump admin |
| World | `geopolitics`, `world` | regions |
| Culture | `culture` (pop-culture) | `awards`, `music`, `movies`, `celebrities`, `tweets-markets`, `top-netflix`, `art-auction` |
| Tech & Science | `tech` | `ai`, `ai-releases`, `big-tech`, company tags (`openai`, `anthropic`, `google`, `nvda`) |
| Mentions | `mention-markets` | earnings calls, speeches |

Implementation: `lib/taxonomy.ts` exports the tree as data:
```ts
type Node = { id: string; label: string; match: (m: Market) => boolean; children?: Node[] }
// e.g. { id: "soccer.epl", label: "Premier League",
//        match: m => m.niche === "soccer" && hasAny(m.tags, ["premier-league","EPL"]) }
```
Facet counts are computed per scan on the server (`/api/meta`). Unknown tags fall into "Other".
Derived attributes parsed once at load (`lib/data/derive.ts`):
- `period`: full game | 1H | 2H | 1Q.. (regex on question: `/\b(1H|2H|1Q|2Q|3Q|4Q|1st Half)\b/`)
- `city`, `temp_kind` for weather (`/temperature in ([A-Za-z .]+) be/`, high/low from tag)
- `crypto_window` from tags (`15M`, `hourly`, `daily`, `weekly`)
- `is_live`: hours_to_close <= 0 (sports in progress, if they appear)
- `recurring`: tag `recurring`

The engine's `classify()` (`pipeline/common.py`) maps tags to `category`/`niche`. T-03 added the niches
`ncaab, ufc, boxing, golf, f1, cricket, xrp, economy` (`mlb`, `fed` already existed). Live tag slugs are
normalized first via `TAG_ALIASES`: `cbb`/`ncaa-basketball`/`college-basketball` → `ncaab`,
`mma` → `ufc`, `formula1` → `f1`. `dataset.load` re-classifies history from stored tags, so a refit
picks up new niches; until then the scanner scores a new niche with its category node (`model_level: "cat"`).

## 3. User data (Supabase Postgres, RLS: `user_id = auth.uid()` on every table)

```sql
create table profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text, timezone text default 'America/New_York',
  bankroll_usd numeric,                 -- for Kelly sizing; user-entered, optional
  kelly_fraction numeric default 0.25,  -- quarter Kelly default
  default_stake_usd numeric default 100,
  odds_format text default 'cents' check (odds_format in ('cents','percent','decimal','american')),
  favorite_topics text[] default '{}',  -- taxonomy ids, e.g. {'sports.nfl','weather'}
  density text default 'comfortable', theme text default 'dark', numbers_mode text default 'simple',  -- display prefs (F-17)
  accepted_terms_at timestamptz,        -- 18+ and Terms checkbox at sign-up
  onboarded_at timestamptz, created_at timestamptz default now()
);

create table subscriptions (
  user_id uuid primary key references auth.users on delete cascade,
  stripe_customer_id text unique, stripe_subscription_id text,
  tier text not null default 'free' check (tier in ('free','pro','premium')),
  status text,                          -- trialing | active | past_due | canceled
  current_period_end timestamptz, cancel_at_period_end boolean default false,
  trialed_at timestamptz,               -- first trial start; checkout offers the 7-day trial only while null
  billing_interval text,                -- month | year, from the Stripe price (admin MRR); null until the next event
  updated_at timestamptz default now()
);
-- Written only by the Stripe webhook (service role). Users can read their own row, never write it.

create table stripe_events (id text primary key, type text not null, processed_at timestamptz default now());
                                        -- webhook idempotency, RLS on with no policies

create table drawer_reveals (           -- free tier: market details opened per day (LIMITS.flagsPerDay)
  user_id uuid references auth.users on delete cascade, day date default current_date, market_id text,
  primary key (user_id, day, market_id)
);

create table presets (                  -- a saved filter + sort + columns
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null, emoji text,
  query jsonb not null,                 -- FilterState (04-filters.md), versioned: {"v":1,...}
  columns text[], sort jsonb,
  is_default boolean default false, position int default 0,
  created_at timestamptz default now(), updated_at timestamptz default now()
);

create table dashboards (               -- a layout of panels, each panel = a preset or a widget
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null, layout jsonb not null,   -- [{panel_id, kind, preset_id|query, x,y,w,h}]
  position int default 0, created_at timestamptz default now()
);

create table watchlist (                -- saved bets / markets to watch
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  market_id text not null, side_index smallint,          -- null = whole market
  note text, target_price numeric,                       -- alert when ask <= target
  snapshot jsonb,                                        -- Market row at save time (question, ask, win_prob, edge)
  created_at timestamptz default now(),
  unique nulls not distinct (user_id, market_id, side_index)   -- one whole-market row per market
);

create table alert_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null, enabled boolean default true,
  kind text not null check (kind in ('preset_match','market_price','edge_change','closing_soon')),
  query jsonb,                          -- for preset_match: FilterState
  market_id text, side_index smallint, threshold numeric,
  channels text[] default '{email}',    -- email | push | telegram | discord
  webhook_url text,                     -- Premium: Discord/Telegram
  cooldown_minutes int default 60, quiet_hours smallint[],   -- [start_hour, end_hour), may wrap midnight
  last_fired_at timestamptz, created_at timestamptz default now()
);

create table alert_events (             -- what fired, for the in-app inbox + dedupe
  id bigserial primary key, rule_id uuid references alert_rules on delete cascade,
  user_id uuid not null references auth.users on delete cascade, market_id text not null, side_index smallint,
  payload jsonb, sent_channels text[], fired_at timestamptz default now(), read_at timestamptz,
  dedupe_key text not null,             -- app sets: rule_id|market_id|side|cooldown bucket
  unique (dedupe_key)
);

create table journal (                  -- bets the user says they placed (manual entry)
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  market_id text not null, side_index smallint not null, outcome text,
  question text, category text, niche text,
  price numeric not null, shares numeric not null, fee numeric default 0,
  placed_at timestamptz not null default now(),
  model_win_prob numeric, model_edge numeric,          -- Kismet numbers at entry
  closing_price numeric,                               -- filled after the market closes (CLV)
  result text check (result in ('won','lost','void','split')), settled_at timestamptz,
  pnl_usd numeric, tags text[], note text
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text unique not null, keys jsonb not null, created_at timestamptz default now()
);
```
Migration: `supabase/migrations/`. Every user table's `user_id` defaults to `auth.uid()`. A trigger on
`auth.users` creates `profiles` + `subscriptions(tier='free')`; a trigger on `auth.sessions` keeps the 3 newest
sessions per user (docs/14 §1). RLS tests: `apps/web/test/rls.test.ts` (PGlite) and `supabase/tests/rls.test.sql` (pgTAP).

Demo mode (no auth): presets, watchlist, favorites and journal live in `localStorage` behind
the same repository interface (`lib/repo/*.ts`: `LocalRepo` and `SupabaseRepo`). At first login
the app offers to import local data into the account.
