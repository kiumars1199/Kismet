// Engine output types. Single source of truth: must match docs/03-data-model.md §1.
// Zod mirrors live in lib/schemas.ts (validation only).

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
  tiers?: { best: number; edge: number };   // docs/18 §2: flag count per tier (flags.json: engine count, flags = best + edge; served /api/meta, counts.json, top*.json: best = the Best-bets list length; docs/03-data-model.md)
  rule: { min_edge: number; confidence_z: number; price_range: [number, number]; max_lift?: number | null };   // max_lift: engine/model.py cap_longshots (null = off; absent = 0.35)
  // Polymarket US coverage of this scan (absent before the US venue shipped; ok=false when the US fetch failed)
  // native = US-only markets scored directly (engine/us_native.py, behind US_NATIVE_SCAN; 0 when off)
  us?: { ok: boolean; markets: number; matched: number; best_on_us: number; best_us_edge: number; native?: number };
  odds_budget?: { month: string | null; used: number | null; limit: number; key: boolean; last_error?: string | null;
    fair?: { started?: number | null; finished?: number | null; ok?: boolean | null; error?: string | null; leagues?: Record<string, string> | null } | null };   // M6: OddsPapi requests this month; key = a key is configured (never the key). used null = log unreadable
  capped?: number;               // Best bets moved to Edge by max_best_per_event (engine/scan.cap_per_event)
}

export type Category = "sports" | "crypto" | "politics" | "finance" | "culture"
                     | "weather" | "tech" | "geopolitics" | "other";
export type MarketType = "moneyline" | "spreads" | "totals" | "props" | "yes/no" | "multi-outcome";
export type ModelLevel = "all" | "cat" | "niche" | "nmt";   // nmt = niche + market type

/** Sharp-sportsbook fair chance for a side: prob 0-1 with the vig removed, books priced, at = snapshot unix seconds. */
export interface SideFair { prob: number; source: "sharp"; books: number; at: number }

/** output/kalshi_fair.json (engine/fair/attach.py write_kalshi, uploaded on its own after `engine fair`): the sharp-sportsbook fair chance of a Kalshi
 *  market's Yes and No by ticker. Each side is a SideFair plus `start` (the game's start, unix s) so a game that started since the write is dropped. */
export interface KalshiFairFile { generated_at: number; max_age_s: number; rows: Record<string, { yes?: SideFair & { start: number }; no?: SideFair & { start: number } }> }

/** The same bet on Kalshi (engine/match/cross.py, attached by engine/match/xattach.py): Kalshi's price for this side, its standard taker
 *  fee per share at that price, and mult = 1 / (ask + fee), the payout per $1 after the fee. at = quote time, unix seconds. */
export interface SideXvenue { venue: "kalshi"; ticker: string; ask: number; fee: number; mult: number; url: string; at: number; side?: "yes" | "no"; size?: number }   // size: contracts on sale at `ask` (a Kalshi bet's own page only, from the live quote)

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
  xvenue?: SideXvenue;      // matched sports sides only: the same bet on Kalshi, after its fee (engine/match/xattach.py)
  fair?: SideFair;          // matched sports sides only: sharp-sportsbook fair chance (engine/fair/attach.py)
  twin?: string;            // Kalshi winner bets, set by the web app: the other team's name when this No side is the same bet as that team's Yes (lib/data/kalshi-home.ts)
  ranges?: SideRanges;      // API only, Free tier: exact numbers replaced by bands (lib/data/gate.ts)
}
/** Free tier bands [low, high]; null = open end. The numeric fields then hold the band's low end. */
export interface SideRanges { roi_pct: [number | null, number | null]; edge: [number | null, number | null] }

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
  validated: boolean;       // category AND horizon made money in the walk-forward test
  backtest: { flags: number; pnl_cents: number; t: number } | null;   // category record
  sides: Side[];
  best: Side;               // the side with the higher edge
  // T-02. Null when Gamma omits it (volume_24h is null for most markets). Filters treat null as "no value".
  volume_24h?: number | null;   // Gamma volume24hr
  created_at?: number | null;   // Gamma createdAt, unix seconds
  competitive?: number;         // abs(mid - 0.5) of the market mid
  // docs/16 §3 market matching (engine job kalshi_match, not built yet). Set only when confidence >= 0.9.
  kalshi_ticker?: string | null;
  starts_at?: number | null;   // Kalshi bets: estimated game start, unix s (docs/03); null/absent = unknown. A bet whose start has passed is never listed.
  fee_mult?: number;           // Kalshi bets: this bet's own fee multiplier (Kalshi sets it for a series, a game or a bet) when it is not the standard 1 (0 = Kalshi charges no fee)
  kalshi_unavailable?: true;   // F4: Kalshi lists this market but its snapshot is filtered out by age or delay for this store: the block says "Not available right now"
  kalshi_matched_ticker?: string;   // F4 (#52): the matcher's Kalshi ticker, kept apart from kalshi_ticker so the bet venue doesn't flip to Kalshi
  kalshi_match_conf?: number;
  market_slug?: string;     // Gamma market slug (event slug is `slug`)
  us?: UsQuote | null;      // Polymarket US twin; absent on scans before it shipped
  // "us" = a US-only market scored at US prices (engine/us_native.py): id "us-<US id>", event_id "us:<US event id>",
  // slug = US event slug, market_slug = US market slug, url = its polymarket.us/event page, tokens ["", ""]
  // (no CLOB book; the US book is read server-side). Absent = a Polymarket (international) market.
  venue?: "us";
  // F4: the same outcome on each venue it is listed on, built when the store loads: the Polymarket and Polymarket US rows
// come from this market's own scan row (the same numbers its card shows), the Kalshi row from output/venues.json (engine/
// venues.py), a snapshot no newer than this store's scan (so Free's delayed store never sees a fresher Kalshi price).
// Absent = listed on one venue only, or the Kalshi snapshot does not fit this scan.
  venues?: VenueQuote[];
}
// F4: one venue's price for the market's best side. `url` is the venue's plain market page (F6 reuses it for deep links).
// multiplier = 1 / (price + fee) with the venue's own fee (Kalshi: its standard taker fee worked for a $100 order, engine/venues.py); null = none known, show the % only.
// at = unix s of the data (the scan for Polymarket and US, the Kalshi crawl for Kalshi); conf = Kalshi match score 0..1.
export interface VenueQuote {
  venue: "polymarket" | "us" | "kalshi";
  price: number | null;       // 0..1
  multiplier: number | null;
  url: string;
  at?: number;
  conf?: number;
}
// F14, output/history.json: the best side's price history per flag row, columnar, <= 200 points, <= 90 days, Polymarket only.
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
// output/venues.json: only markets on 2+ venues, for the scan it was built from, plus its last two snapshots in `prev`
// (the store takes the newest snapshot whose Kalshi crawl (kalshi_fetched_at) is no newer than its own scan).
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
  // T-44: retention, capacity_usd, limit_price, limit_edge are absent and stakes is [] on the Free tier (API only;
  // the engine always writes them).
  retention?: number;       // net_edge / gross_edge
  capacity_usd?: number;    // $ you can buy before edge < min_edge
  stakes: StakeRow[];       // $25, $100, $500, $1000
  limit_price?: number; limit_edge?: number;
  verdict: Verdict; warning?: string;
  ask_size?: number | null;   // T-02: shares at best ask of the best side's book
  bid_size?: number | null;   // shares at best bid
}
// docs/18 §2: "best" = Best bets rule; "edge" = More bets with an edge (lower confidence). Missing = "best".
export type FlagTier = "best" | "edge";
export interface Flag extends Market { execution: Execution; tier?: FlagTier }

// output/model.json (curves for charts). Node `level` uses the engine's long names.
export type ModelNodeLevel = "all" | "category" | "niche" | "niche+type";
export interface ModelNode {
  level: ModelNodeLevel; horizon_h: number; key: string; market_type: string;   // "all" unless niche+type
  n: number; neff: number; events: number;
  win_prob_at_price: Record<string, number>;   // {"0.05": 0.03, ..., "0.95": 0.97}
  theta?: number[]; cov?: number[][];          // fit: win chance at any price (lib/reprice.ts predictAt, server only)
}
export interface ModelFile { half_life_days: number | null; fitted_at: number; nodes: ModelNode[]; knots?: number[]; [k: string]: unknown }

// output/backtest.json. `results` is keyed by half-life as a string ("21", ..., "None").
export interface BacktestRecord {
  flags: number; events?: number; win_rate?: number; avg_price?: number;
  pnl_cents_per_share?: number; roi_pct?: number; t_stat?: number;
}
export interface BacktestResult {
  taker: BacktestRecord; maker: BacktestRecord; taker_tight_spread: BacktestRecord;
  baseline_all_bets_taker: BacktestRecord;
  by_category: Record<string, BacktestRecord>; by_horizon: Record<string, BacktestRecord>;
  edge_buckets: unknown; folds: unknown[];
  // docs/18 §1: payout bands "<1.5x" | "1.5-2x" | "2-3x" | "3-5x" | "5-10x" | "10x+", per tier.
  by_pays?: Partial<Record<FlagTier, Record<PaysBand, PaysBandRecord>>>;
  [k: string]: unknown;
}
export type PaysBand = "<1.5x" | "1.5-2x" | "2-3x" | "3-5x" | "5-10x" | "10x+";
export interface PaysBandRecord extends BacktestRecord { predicted_win_rate?: number }
// docs/18 §5.4: combo backtest, keyed by leg count ("2", "3").
export interface ComboBacktestRecord {
  combos: number; win_rate?: number; predicted_win_rate?: number; avg_pays?: number;
  roi_pct?: number; t_stat?: number;
}
export interface BacktestFile {
  chosen_half_life_days: number | null; results: Record<string, BacktestResult>;
  combos?: Record<string, ComboBacktestRecord>;
  /** Nov 21 (docs/03): the same test on an evenly sampled year; the store serves it as the backtest when present. */
  even_weeks?: EvenWeeksRun;
  /** Set by the store when it serves `even_weeks`: the production-history run it replaced (no `even_weeks`). */
  concentrated?: BacktestFile;
  /** Model audit (docs/launch/model-audit.md): training stops this many days before each fold. */
  embargo_days?: number;
  /** Model audit: only rows with a tight live book were scored (null/absent: every row). */
  tradable?: { max_p90_spread?: number; min_n?: number; max_yes_sum?: number; rows: number; of: number } | null;
  [k: string]: unknown;
}
export interface EvenWeeksRun extends BacktestFile {
  sample?: { days: number; window_days: number; per_window: number; per_niche_month: number };
  ran_at?: number;
}

// Derived at load (lib/data/derive.ts, docs/03 §2).
export type Period = "full" | "1H" | "2H" | "1Q" | "2Q" | "3Q" | "4Q";
export type Frequency = "recurring" | "15M" | "hourly" | "daily" | "weekly";
export interface Derived {
  period: Period;
  city: string | null;                      // weather only
  temp_kind: "high" | "low" | null;         // weather only
  crypto_window: "15M" | "hourly" | "daily" | "weekly" | null;
  frequency: Frequency[];
  is_live: boolean;                         // hours_to_close <= 0
  recurring: boolean;
}
export type StoreMarket = Market & { derived: Derived; execution?: Execution; tier?: FlagTier; has_edge?: boolean };   // tier: flags only; has_edge: lib/data/edge.ts (T-cov2)

// output/top.json, top-<category>.json, counts.json (T-295, docs/03 § Precomputed files): written after each scan
// (engine/precompute.py), rotated to *-prev.json / *-prev2.json like flags.json. Exact numbers: the server gates them.
export interface TopRow { market: Flag; side: Side }   // ApiRow-shaped (lib/api.ts), before derive() and gating
export interface TopQuery { view: "flags"; tier: "best"; verdicts: Verdict[]; win_prob_min: number; sort: "roi desc"; category?: Category }
export interface TopFile { meta: ScanMeta; query: TopQuery; total: number; rows: TopRow[] }
export interface CountsFile {
  scanned_at: number;
  meta: ScanMeta;                                       // flags.json meta (rule, instance, verdicts)
  markets_scanned: number;
  flags: number;                                        // flags.json rows, both tiers
  tiers: Record<FlagTier, number>;
  verdicts: Partial<Record<Verdict, number>>;
  best_bets: { total: number; sections: Record<"worth it" | "thin", number>; by_category: Partial<Record<Category, number>> };
}

// output/events.json (T-05): event slug -> markets, used by the extension lookup
export type EventsFile = Record<string, { event_id: string; event: string; market_ids: string[]; flag_ids: string[] }>;

// output/kalshi_record.json (pipeline/kalshi_record.py, Dec 24): how Today's Kalshi games did. Shares are 0-1; `ret` is per $1 staked, after the fee.
export interface KalshiRecordFigures { n: number; won: number | null; said: number | null; ret: number | null }   // null when n is 0
export interface KalshiRecordFile {
  meta: { updated_at: number; since: number | null; waiting: number; no_result: number };   // since: unix s of the first game written down
  all: KalshiRecordFigures;
  bands: (KalshiRecordFigures & { lo: number; hi: number })[];   // by the price written down, in percent
  recent: { ticker: string; title: string; pick: string; topic: string; ask: number; start: number; won: boolean }[];   // newest first, at most 12
}

// output/ledger.jsonl + ledger_summary.json (T-04, F-29): live forward record of every flag
export interface LedgerEntry {
  id: string; side_index: 0 | 1; outcome: string; question: string;
  category: Category; niche: string;
  ask: number; fee: number; win_prob: number; edge: number;
  verdict: Verdict; flagged_at: number;
  closes_at: number; token: string | null;
  result?: "won" | "lost"; pnl?: number;
  closing_price?: number | null; clv?: number | null;
  graded_at?: number;
  event_id?: string;              // rows logged after the US venue shipped
  // Polymarket US price when the bet was listed there (pipeline/venue_us.py); graded at US price and fee
  us_slug?: string; us_side?: 0 | 1; us_ask?: number; us_fee?: number; us_edge?: number | null;
  us_result?: "won" | "lost"; us_pnl?: number; us_settled_by?: "us" | "intl";
  venue?: "us";                  // US-only market (token null): graded from US settlement only, result/pnl = us_result/us_pnl
}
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
  // keyed by band ("<1.5x", "1.5-2x", "2-3x", "3-5x", "5-10x", "10x+") and "all". The honest claim:
  // "beats another bet at the multiplier you wanted anyway".
  vs_same_payout?: Record<string, { picks: PayoutStats; others: PayoutStats }>;
}
export interface PayoutStats { entries: number; graded: number; wins: number; avg_pnl: number | null;
  roi_pct: number | null; events: number }

// output/kalshi.json (optional; KALSHI_DATA_PERMISSION=true only; docs/03 § kalshi.json). Kalshi's data: credit it.
export interface KalshiMarket {
  ticker: string; event_ticker: string; series_ticker: string;
  title: string; subtitle: string;
  start_ts?: number | null;   // Dec 7: estimated game start, unix s (engine kick-off rule); null/absent = unknown
  topic?: string;           // F3: a taxonomy id from lib/taxonomy.ts ("sports.nfl", "crypto.other", "other"); absent in older files
  yes_bid_cents: number | null; yes_ask_cents: number | null;
  // added Nov 2026 (optional: files written before then lack them; null = Kalshi sent no value)
  no_bid_cents?: number | null; no_ask_cents?: number | null; last_price_cents?: number | null;
  volume: number;
  volume_24h?: number | null; open_interest?: number | null; status?: string | null;
  close_time: string | null;
  url: string;
  source: "Kalshi";
}
export interface KalshiComboLeg {
  market_ticker: string; event_ticker: string; side: "yes" | "no"; title: string;
  ask_cents: number | null;
  url: string;
}
export interface KalshiCombo {
  ticker: string; event_ticker: string; collection_ticker: string; title: string;
  legs: KalshiComboLeg[];
  same_event: boolean;
  kalshi_yes_bid_cents: number | null; kalshi_yes_ask_cents: number | null;
  legs_product_cents: number | null;
  price_basis: "kalshi_quote" | "legs_product";
  volume: number; close_time: string | null; url: string; source: "Kalshi";
}
export interface KalshiSettled {
  ticker: string; event_ticker: string; title: string; subtitle: string;
  result: "yes" | "no";
  status: string | null;
  close_time: string | null;
  settled_seen_at: number;
  url: string; source: "Kalshi";
}
/** output/kalshi_index.json (F3): every open Kalshi market, one array per row in `meta.columns` order
 *  ("ticker", "title", "subtitle", "topic", "series", "yes_bid_cents", "yes_ask_cents", "last_price_cents", "volume",
 *  "close_epoch"). Server only: the browser gets filtered pages from /api/markets?venue=kalshi. */
export interface KalshiIndexFile {
  meta: { source: "Kalshi"; attribution: string; fetched_at: number; n: number; columns: string[]; fee_mult?: Record<string, number> };   // fee_mult: series, and single bets by ticker, with their own fee (Dec 26)
  /** The 11th element (start_ts: estimated game start, unix s, null = unknown) was appended Dec 7: older files have 10 and read as unknown. */
  rows: [string, string, string, string, string, number | null, number | null, number | null, number, number | null, (number | null)?][];
}
/** output/polymarket_index.json (F3 fix, engine/pm_index.py): every open two-outcome Polymarket market, one array per row
 *  in `meta.columns` order ("id", "question", "event", "slug", "category", "niche", "tags", "volume", "close_epoch").
 *  No prices. Server only: the browser gets at most 10 matches in /api/markets (`unpriced`). */
export interface PolymarketIndexFile {
  meta: { source: "Polymarket"; fetched_at: number; n: number; columns: string[] };
  rows: [string, string, string, string, string, string, string[], number, number | null][];
}
export interface KalshiFile {
  meta: {
    source: "Kalshi"; attribution: string; fetched_at: number; api: string; n_markets: number; n_combos: number;
    n_markets_open?: number; n_events?: number; complete?: boolean; n_settled?: number; pages?: number;
    notes?: string[]; seconds?: number; complete_at?: number | null;
    filled?: Record<string, number | null>;   // Nov 21: share of kept markets with each newer field non-null
  };
  markets: KalshiMarket[];
  combos: KalshiCombo[];
  settled?: KalshiSettled[];
}
