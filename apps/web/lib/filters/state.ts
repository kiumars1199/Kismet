// FilterState: one object drives URL, presets, alerts and the API (docs/04 § FilterState).
import "@/lib/zod-jitless";
import { z } from "zod";
import { Category, MarketType, Verdict } from "@/lib/schemas";
import { EDGE_VERDICTS } from "@/lib/data/edge";

export const SortKey = z.enum([
  "edge", "edge_low", "realistic_edge", "roi", "win_prob", "price", "closes",
  "volume", "volume_24h", "liquidity", "spread", "capacity", "retention",
  "evidence", "competitive", "newest",
  "pays",                                            // 1 / (ask + fee); "Biggest payout" (docs/18 §3); reorders only (QA-A #68)
]);
export type SortKey = z.infer<typeof SortKey>;

export const PeriodEnum = z.enum(["full", "1H", "2H", "1Q", "2Q", "3Q", "4Q"]);
export const FrequencyEnum = z.enum(["recurring", "15M", "hourly", "daily", "weekly"]);
export const SideChoice = z.enum(["best", "yes", "no", "favorite", "underdog"]);

export const FilterState = z.object({
  v: z.literal(1).default(1),
  q: z.string().max(120).optional(),
  view: z.enum(["markets", "flags"]).default("markets"),
  tier: z.enum(["best", "edge", "all"]).default("best"),   // flags view only (docs/18 §2); widened by tierOf()
  categories: z.array(Category).optional(),          // include
  exclude_categories: z.array(Category).optional(),  // "hide sports"
  topics: z.array(z.string()).optional(),            // taxonomy ids, OR within, AND with categories
  market_types: z.array(MarketType).optional(),
  periods: z.array(PeriodEnum).optional(),
  side: SideChoice.default("best"),
  // F3: which venue's markets. "all" (default): Polymarket rows, plus Kalshi matches when q is set; "polymarket": Polymarket
  // only; "kalshi": Kalshi rows only (the response's `kalshi` page; Kalshi has no model chance, so no flags).
  venue: z.enum(["all", "polymarket", "kalshi"]).default("all"),
  price_min: z.number().min(0).max(1).optional(), price_max: z.number().min(0).max(1).optional(),
  pays_min: z.number().min(0).optional(), pays_max: z.number().min(0).optional(),   // payout multiplier 1/ask, [min, max) (docs/13 §2)
  win_prob_min: z.number().min(0).max(1).optional(), win_prob_max: z.number().min(0).max(1).optional(),
  edge_min: z.number().optional(),                   // e.g. 0.02
  edge_low_positive: z.boolean().optional(),         // confident only
  roi_min: z.number().optional(),
  validated_only: z.boolean().optional(),
  verdicts: z.array(Verdict).optional(),             // flags view
  // flags view: only bets you can place on Polymarket US at a price still worth it there (docs/OVERHAUL.md §G2).
  // Off by default (owner, Dec 1: "always keep it off", most bets aren't on Polymarket US); the user turns it on.
  // A no-op on a scan without US coverage (lib/filters/us.ts usActive).
  us: z.boolean().default(false),
  retention_min: z.number().min(0).optional(), capacity_min_usd: z.number().min(0).optional(),
  min_events: z.number().int().min(0).optional(),           // evidence size
  closes_within_h: z.number().min(0).optional(), closes_after_h: z.number().min(0).optional(),
  closes_from: z.number().min(0).optional(), closes_to: z.number().min(0).optional(),   // absolute close window, unix s (Marc, Nov 22: pick dates)
  live_only: z.boolean().optional(),
  frequency: z.array(FrequencyEnum).optional(),
  volume_min: z.number().min(0).optional(), volume_24h_min: z.number().min(0).optional(),
  liquidity_min: z.number().min(0).optional(), spread_max: z.number().min(0).optional(),
  watchlisted_only: z.boolean().optional(), favorites_only: z.boolean().optional(),
  strict_tier: z.boolean().optional(),               // UI v2 home: a payout range keeps tier "best" (tierOf); the old multiplier filter still widens
  group_by_event: z.boolean().default(true),
  ladder: z.boolean().default(false),   // T-cov3, Best bets only: one bet per event + moreInEvent (lib/data/edge.ts ladder); off until the engine counts mirror it
  sort: z.object({ key: SortKey, dir: z.enum(["asc", "desc"]) })
        .default({ key: "roi", dir: "desc" }),       // shown as "Best estimated return"
  win_prob_floor_default: z.number().default(0.4),     // default view hides < 40% chance (long shots)
  tz: z.string().max(64).regex(/^[A-Za-z0-9_+\-/]+$/).optional(),   // IANA zone for "today"/"tomorrow" in q
  page: z.number().int().min(1).max(100_000).default(1), page_size: z.number().int().min(1).max(200).default(50),
});
export type FilterState = z.infer<typeof FilterState>;
export type FilterInput = z.input<typeof FilterState>;

/** docs/18 §3: on the flags view, a Pays filter or the "Biggest payout" sort searches both tiers, so asking for
 *  10x finds the lower-confidence bets too. An explicit tier=edge stays as asked. */
export const tierOf = (f: Pick<FilterState, "tier" | "pays_min" | "pays_max" | "sort"> & { strict_tier?: boolean }): FilterState["tier"] =>
  f.tier === "best" && !f.strict_tier && (f.pays_min !== undefined || f.pays_max !== undefined) ? "all" : f.tier;   // UI v2: the Ice range tabs set strict_tier, so a range never widens Best bets   // QA-A #68: a sort never widens the set

export const defaultState = (): FilterState => FilterState.parse({});

/** Best bets = flags whose price check isn't "not worth it" (the list lives in lib/data/edge.ts, client-safe). */
export const BEST_BETS_VERDICTS: z.infer<typeof Verdict>[] = [...EDGE_VERDICTS];

/** Best bets "Closing soon" strip: the same query on the server's first page (lib/data/respond.ts firstPage) and in
 *  the browser (BestBets), so the server-rendered strip is the one the client would fetch. */
export const CLOSING_SOON: Partial<FilterState> = { closes_within_h: 3, sort: { key: "closes", dir: "asc" }, page: 1, page_size: 5, group_by_event: false };
