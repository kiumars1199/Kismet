// Zod mirrors of lib/types.ts, used to validate engine output on load (log, don't crash).
import "@/lib/zod-jitless";
import { z } from "zod";
import * as words from "@/lib/enums";

// the same words as the browser's lists, in the full library: lib/mcp/server.ts turns them into JSON Schema, which the mini ones can't do
export const Category = z.enum(words.Category.options);
export const MarketType = z.enum(words.MarketType.options);
export const Verdict = z.enum(words.Verdict.options);
export const ModelLevel = z.enum(["all", "cat", "niche", "nmt"]);

export const ScanMeta = z.object({
  instance: z.string(),
  platform: z.enum(["polymarket", "kalshi"]),
  scanned_at: z.number(),
  model_half_life_days: z.number().nullable(),
  markets_scanned: z.number(),
  flags: z.number(),
  verdicts: z.record(z.string(), z.number()).optional(),
  tiers: z.object({ best: z.number(), edge: z.number() }).optional(),
  odds_budget: z.object({ month: z.string().nullable(), used: z.number().nullable(), limit: z.number(), key: z.boolean(), last_error: z.string().nullable().optional(),
    fair: z.object({ started: z.number().nullable().optional(), finished: z.number().nullable().optional(), ok: z.boolean().nullable().optional(), error: z.string().nullable().optional(), leagues: z.record(z.string(), z.string()).nullable().optional() }).nullable().optional() }).optional(),   // M6: OddsPapi requests this month (ops/monitor.py)
  rule: z.object({ min_edge: z.number(), confidence_z: z.number(), price_range: z.tuple([z.number(), z.number()]), max_lift: z.number().nullable().optional() }),
});

export const Side = z.object({
  side_index: z.union([z.literal(0), z.literal(1)]),
  outcome: z.string(),
  ask: z.number(), mid: z.number(), fee: z.number(),
  win_prob: z.number(), win_prob_low: z.number(),
  edge: z.number(), edge_low: z.number(), roi_pct: z.number(),
  model_level: ModelLevel, model_neff: z.number(), model_events: z.number(),
  realistic_edge: z.number().nullable().optional(),
  fair: z.object({ prob: z.number(), source: z.literal("sharp"), books: z.number(), at: z.number() }).optional(),
  xvenue: z.object({ venue: z.literal("kalshi"), ticker: z.string(), ask: z.number(), fee: z.number(), mult: z.number(), url: z.string().regex(/^https:\/\/kalshi\.com\/markets\/\S+$/), at: z.number(), side: z.enum(["yes", "no"]).optional(), size: z.number().optional() }).optional(),
});

const opt = z.number().optional();
export const Market = z.object({
  id: z.string(), question: z.string(),
  event: z.string(), event_id: z.string(), slug: z.string(), url: z.string(), image: z.string().nullable().optional(),
  tokens: z.tuple([z.string(), z.string()]),
  category: Category, niche: z.string(), market_type: MarketType, tags: z.array(z.string()),
  hours_to_close: z.number(), closes_at: z.number(),
  horizon_h: z.union([z.literal(1), z.literal(6), z.literal(24), z.literal(72), z.literal(168)]),
  volume: z.number(), liquidity: z.number(), spread: z.number(),
  validated: z.boolean(),
  backtest: z.object({ flags: z.number(), pnl_cents: z.number(), t: z.number() }).nullable(),
  sides: z.array(Side), best: Side,
  volume_24h: opt.nullable(), created_at: opt.nullable(), competitive: opt,
  kalshi_ticker: z.string().nullable().optional(), kalshi_match_conf: opt, kalshi_matched_ticker: z.string().optional(),
  venues: z.array(z.object({
    venue: z.enum(["polymarket", "us", "kalshi"]), price: z.number().nullable(), multiplier: z.number().nullable(), url: z.string(),
  })).optional(),
});

export const StakeRow = z.object({
  stake_usd: z.number(), filled_usd: z.number(), shares: z.number(), avg_price: z.number(),
  edge: z.number(), expected_profit_usd: z.number(), roi_pct: z.number(),
});
export const Execution = z.object({
  book_ok: z.boolean(), best_bid: z.number().nullable(), best_ask: z.number(), book_mid: z.number(),
  spread: z.number(), spread_cost: z.number(), fee_at_ask: z.number(),
  gross_edge: z.number(), net_edge: z.number(), retention: z.number(), capacity_usd: z.number(),
  stakes: z.array(StakeRow), limit_price: z.number(), limit_edge: z.number(),
  verdict: Verdict, warning: z.string().optional(),
  ask_size: z.number().nullable().optional(), bid_size: z.number().nullable().optional(),
});
export const Flag = Market.extend({ execution: Execution, tier: z.enum(["best", "edge"]).optional() });

/** output/kalshi_fair.json (docs/03-data-model.md): each side is checked on its own, so one bad row never drops the file. */
const KalshiSideFairSchema = z.object({ prob: z.number().gt(0).lt(1), source: z.literal("sharp"), books: z.number(), at: z.number(), start: z.number() });
export const KalshiFair = z.object({
  generated_at: z.number(), max_age_s: z.number(),
  rows: z.record(z.string(), z.object({ yes: z.unknown().optional(), no: z.unknown().optional() })),
}).transform((f) => {
  const rows: Record<string, { yes?: z.infer<typeof KalshiSideFairSchema>; no?: z.infer<typeof KalshiSideFairSchema> }> = {};
  for (const [t, r] of Object.entries(f.rows)) {
    const yes = KalshiSideFairSchema.safeParse(r.yes), no = KalshiSideFairSchema.safeParse(r.no);
    if (yes.success || no.success) rows[t] = { ...(yes.success ? { yes: yes.data } : {}), ...(no.success ? { no: no.data } : {}) };
  }
  return { ...f, rows };
});
