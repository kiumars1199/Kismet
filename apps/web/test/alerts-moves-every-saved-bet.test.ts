// Dec 28: "The price of a saved bet moves" looked at the ten saved bets closing soonest, always the same ones. With more than ten saved, the others
// could move as much as they liked and no alert came. A bet that didn't answer once also lost the price it is compared with.
import { expect, it, vi } from "vitest";
import { movesNow, runRules, type Deps } from "@/lib/alerts";
import type { AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";

const START = Date.parse("2026-12-01T12:00:00Z"), RUN = 600_000;
const id = (i: number) => `kalshi:KXNBA-27-T${i}`;
const list = Array.from({ length: 23 }, (_, i) => ({ market_id: id(i), side_index: 0 as const, snapshot: { closes_at: START / 1000 + (i + 2) * 86_400 } }));

/** The alert's own run, every ten minutes as on the site, with what it saves carried from one run to the next. */
function alert(price: (market: string) => number | null) {
  let query: AlertRule["query"] = { _preset: "price_moves" } as AlertRule["query"];
  const told: string[] = [], looked: string[][] = [];
  return { told, looked, query: () => query as { _prices?: Record<string, number> }, run: async (n: number) => {
    const now = new Date(START + n * RUN), seen: string[] = [];
    looked.push(seen);
    const fetchMarket = async (m: string) => {
      seen.push(m);
      const ask = price(m);
      const side = (i: 0 | 1) => ({ side_index: i, outcome: i ? "No" : "Yes", ask: i ? 1 - ask! : ask, win_prob: 0.5, xvenue: { at: now.getTime() / 1000 } });
      return ask === null ? null : { id: m, question: m, niche: "nba", tags: ["nba"], category: "sports", closes_at: START / 1000 + 40 * 86_400, sides: [side(0), side(1)], best: side(0), tokens: [] } as unknown as Market;
    };
    const rule = { id: "r", enabled: true, kind: "edge_change", name: "Price moves on saved bets", query, market_id: null, side_index: null, threshold: 0, channels: [], cooldown_minutes: 60, quiet_hours: null, webhook_url: null, last_fired_at: null, created_at: "" } as unknown as AlertRule;
    const insert = vi.fn(async (e: object) => { told.push((e as { market_id: string }).market_id); return { id: "e", ...e }; });
    await runRules([rule], { repo: { journal: { list: async () => [] }, watchlist: { list: async () => list }, alert_events: { insert }, alert_rules: { update: async (_: string, p: Partial<AlertRule>) => { if (p.query) query = p.query; return null; } } }, now, timeZone: "UTC", memory: new Map(), fetchMarket, fetchMarkets: async () => ({ rows: [] }), fetchBook: async () => null } as unknown as Deps);
  } };
}

it("every saved bet gets its turn, ten a run at most, the five closing soonest every time", async () => {
  const a = alert(() => 0.5);
  for (let n = 0; n < 4; n++) await a.run(n);
  for (const seen of a.looked) {
    expect(seen).toHaveLength(10);
    expect(new Set(seen).size).toBe(10);
    expect(seen.slice(0, 5)).toEqual(list.slice(0, 5).map((w) => w.market_id));
  }
  expect(new Set(a.looked.flat()).size).toBe(23);
  expect(Object.keys(a.query()._prices!)).toHaveLength(23);   // the ones not looked at this time are remembered
});

it("the last of 23 saved bets moves: told, once", async () => {
  let p = 0.5;
  const a = alert((m) => (m === id(22) ? p : 0.5));
  for (let n = 0; n < 4; n++) await a.run(n);
  p = 0.6;
  for (let n = 4; n < 12; n++) await a.run(n);
  expect(a.told).toEqual([id(22)]);
});

it("a bet that doesn't answer once keeps the price it is compared with", async () => {
  let p: number | null = 0.5;
  const a = alert((m) => (m === id(0) ? p : 0.5));
  await a.run(0);
  p = null; await a.run(1);
  p = 0.6; await a.run(2);
  expect(a.told).toEqual([id(0)]);
});

it("ten or fewer: all of them, every run", () => {
  const ids = list.slice(0, 10).map((w) => w.market_id);
  expect(movesNow(ids, new Date(START))).toEqual(ids);
});
