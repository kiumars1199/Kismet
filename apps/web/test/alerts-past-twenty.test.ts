// Dec 28: "A bet is decided" and "Someone bets $10,000 or more" watched the first twenty saved bets, always the same ones. With more saved, the others
// could be decided, or traded, and no alert came. Saved Kalshi bets also took up places in the trade alert, which only Polymarket's trades can fire.
import { expect, it, vi } from "vitest";
import { decidedNow, runRules, type Deps } from "@/lib/alerts";
import type { AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";

const START = Date.parse("2026-12-01T12:00:00Z"), RUN = 600_000;
const saved = (ids: string[]) => ids.map((market_id, i) => ({ market_id, side_index: 0 as const, snapshot: { closes_at: START / 1000 + (i + 2) * 86_400 } }));
const deps = (list: ReturnType<typeof saved>, now: Date, told: string[], more: Partial<Deps>) => ({
  repo: {
    journal: { list: async () => [] }, watchlist: { list: async () => list }, alert_rules: { update: async () => ({}) },
    alert_events: { insert: async (e: { market_id: string }) => { told.push(e.market_id); return { id: "e", ...e }; } },
  },
  fetchMarkets: async () => ({ rows: [] }), fetchMarket: async () => null, fetchBook: async () => null, memory: new Map(), timeZone: "UTC", now, ...more,
}) as unknown as Deps;
const rule = (kind: AlertRule["kind"]) => ({ id: "r", enabled: true, kind, name: "Mine", query: null, market_id: null, side_index: null, threshold: null,
  channels: [], cooldown_minutes: 60, quiet_hours: null, webhook_url: null, last_fired_at: null }) as unknown as AlertRule;

it("the last of 45 saved bets is decided early: told within the hour, never more than twenty asked a run", async () => {
  const ids = Array.from({ length: 45 }, (_, i) => `m${i}`), told: string[] = [];
  for (let n = 0; n < 6; n++) {
    const fetchSettlement = vi.fn(async (id: string) => ({ resolved: id === "m44" && !told.length, winner_side_index: 0, closing_prices: [1, 0] }));
    await runRules([rule("settled")], deps(saved(ids), new Date(START + n * RUN), told, { fetchSettlement: fetchSettlement as never }));
    expect(fetchSettlement.mock.calls.length).toBeLessThanOrEqual(20);
    expect(fetchSettlement.mock.calls.slice(0, 10).map(([id]) => id)).toEqual(ids.slice(0, 10));
  }
  expect(told).toEqual(["m44"]);
});

it("twenty or fewer: all of them, every run", () => {
  const ids = Array.from({ length: 20 }, (_, i) => `m${i}`);
  expect(decidedNow(ids, new Date(START))).toEqual(ids);
});

it("a big trade on a Polymarket bet saved behind 30 Kalshi bets and 24 others is told", async () => {
  const ids = [...Array.from({ length: 30 }, (_, i) => `kalshi:KXNBA-27-T${i}`), ...Array.from({ length: 25 }, (_, i) => `m${i}`)], told: string[] = [];
  const fetchMarket = vi.fn(async (id: string) => {
    const side = { side_index: 0, outcome: "Yes", ask: 0.5, win_prob: 0.5 };
    return { id, question: id, event: "E", category: "sports", niche: "nba", tags: [], event_id: `ev-${id}`, tokens: [`${id}-0`, `${id}-1`], sides: [side, side], best: side, closes_at: START / 1000 + 86_400 } as unknown as Market;
  });
  const fetchBigTrades = vi.fn(async (events: string[]) => (events.includes("ev-m24")
    ? [{ token_id: "m24-0", side: "BUY" as const, outcome: "Yes", usd: 12_000, price: 0.5, ts: START / 1000 - 60, tx: "0x1" }] : []));
  await runRules([rule("big_trade")], deps(saved(ids), new Date(START), told, { fetchMarket, fetchBigTrades }));
  expect(told).toEqual(["m24"]);
  expect(fetchMarket.mock.calls.some(([id]) => id.startsWith("kalshi:"))).toBe(false);
});
