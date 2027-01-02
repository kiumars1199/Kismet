// FilterState: one object drives URL, presets, alerts and the API (docs/04 § FilterState).
import "@/lib/zod-jitless";
import * as z from "zod/mini";   // the browser loads this file: the full library is 26 kB on nine pages
import { Category, MarketType, Verdict } from "@/lib/enums";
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

/** Saved bets sent in one link: a longer one is refused on the way. */
export const IDS_MAX = 100;

export const FilterState = z.object({
  v: z._default(z.literal(1), 1),
  q: z.optional(z.string().check(z.maxLength(120))),
  view: z._default(z.enum(["markets", "flags"]), "markets"),
  tier: z._default(z.enum(["best", "edge", "all"]), "best"),   // flags view only (docs/18 §2); widened by tierOf()
  categories: z.optional(z.array(Category)),          // include
  exclude_categories: z.optional(z.array(Category)),  // "hide sports"
  topics: z.optional(z.array(z.string())),            // taxonomy ids, OR within, AND with categories
  market_types: z.optional(z.array(MarketType)),
  periods: z.optional(z.array(PeriodEnum)),
  side: z._default(SideChoice, "best"),
  // F3: which venue's markets. "all" (default): Polymarket rows, plus Kalshi matches when q is set; "polymarket": Polymarket
  // only; "kalshi": Kalshi rows only (the response's `kalshi` page; Kalshi has no model chance, so no flags).
  venue: z._default(z.enum(["all", "polymarket", "kalshi"]), "all"),
  price_min: z.optional(z.number().check(z.gte(0), z.lte(1))), price_max: z.optional(z.number().check(z.gte(0), z.lte(1))),
  pays_min: z.optional(z.number().check(z.gte(0))), pays_max: z.optional(z.number().check(z.gte(0))),   // payout multiplier 1/ask, [min, max) (docs/13 §2)
  win_prob_min: z.optional(z.number().check(z.gte(0), z.lte(1))), win_prob_max: z.optional(z.number().check(z.gte(0), z.lte(1))),
  edge_min: z.optional(z.number()),                   // e.g. 0.02
  edge_low_positive: z.optional(z.boolean()),         // confident only
  roi_min: z.optional(z.number()),
  validated_only: z.optional(z.boolean()),
  verdicts: z.optional(z.array(Verdict)),             // flags view
  // flags view: only bets you can place on Polymarket US at a price still worth it there (docs/OVERHAUL.md §G2).
  // Off by default (owner, Dec 1: "always keep it off", most bets aren't on Polymarket US); the user turns it on.
  // A no-op on a scan without US coverage (lib/filters/us.ts usActive).
  us: z._default(z.boolean(), false),
  retention_min: z.optional(z.number().check(z.gte(0))), capacity_min_usd: z.optional(z.number().check(z.gte(0))),
  min_events: z.optional(z.int().check(z.gte(0))),           // evidence size
  closes_within_h: z.optional(z.number().check(z.gte(0))), closes_after_h: z.optional(z.number().check(z.gte(0))),
  closes_from: z.optional(z.number().check(z.gte(0))), closes_to: z.optional(z.number().check(z.gte(0))),   // absolute close window, unix s (Marc, Nov 22: pick dates)
  live_only: z.optional(z.boolean()),
  frequency: z.optional(z.array(FrequencyEnum)),
  volume_min: z.optional(z.number().check(z.gte(0))), volume_24h_min: z.optional(z.number().check(z.gte(0))),
  liquidity_min: z.optional(z.number().check(z.gte(0))), spread_max: z.optional(z.number().check(z.gte(0))),
  watchlisted_only: z.optional(z.boolean()), favorites_only: z.optional(z.boolean()),
  ids: z.optional(z.array(z.string().check(z.maxLength(120))).check(z.maxLength(IDS_MAX))),   // only these bets: what "My list only" asks the server for (lib/filters/user.ts), never in the page's own link
  strict_tier: z.optional(z.boolean()),               // UI v2 home: a payout range keeps tier "best" (tierOf); the old multiplier filter still widens
  group_by_event: z._default(z.boolean(), true),
  ladder: z._default(z.boolean(), false),   // T-cov3, Best bets only: one bet per event + moreInEvent (lib/data/edge.ts ladder); off until the engine counts mirror it
  sort: z._default(z.object({ key: SortKey, dir: z.enum(["asc", "desc"]) }), { key: "roi", dir: "desc" }),       // shown as "Best estimated return"
  win_prob_floor_default: z._default(z.number(), 0.4),     // default view hides < 40% chance (long shots)
  tz: z.optional(z.string().check(z.maxLength(64), z.regex(/^[A-Za-z0-9_+\-/]+$/))),   // IANA zone for "today"/"tomorrow" in q
  page: z._default(z.int().check(z.gte(1), z.lte(100_000)), 1), page_size: z._default(z.int().check(z.gte(1), z.lte(200)), 50),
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
