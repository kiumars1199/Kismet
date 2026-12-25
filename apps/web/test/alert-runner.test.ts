// @vitest-environment jsdom
// Dec 25: one lost answer while the open tab checked prices, and its alerts stopped until the page was loaded again.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { eventHref } from "@/components/alerts/eventHref";

const rule = { id: "r", created_at: "2026-12-25T00:00:00Z", kind: "market_price", market_id: "m", side_index: 0, threshold: 0.5, enabled: true, name: "A bet", channels: [], query: null, webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null };
const insert = vi.fn(async (row: object) => ({ id: "e", fired_at: new Date().toISOString(), ...row }));
vi.mock("@/lib/repo", () => ({ getRepo: () => ({
  alert_rules: { list: async () => [rule], update: async () => null }, alert_events: { list: async () => [], insert }, watchlist: { list: async () => [] }, journal: { list: async () => [] },
  profile: { get: async () => ({ timezone: "UTC", odds_format: "percent", favorite_topics: [] }) },
}) }));
const side = { side_index: 0, outcome: "Yes", ask: 0.4, win_prob: 0.5, fee: 0, roi_pct: 1 };
vi.mock("@/lib/api", () => ({ fetchFlags: vi.fn(), fetchMarkets: vi.fn(), fetchMarket: async () => ({ market: { id: "m", question: "Q?", category: "sports", niche: "nfl", closes_at: Date.now() / 1000 + 9e5, tokens: ["t", "u"], sides: [side, side], best: side } }) }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("a price answer that never comes ends, and the next check still alerts", async () => {
  let n = 0;
  vi.stubGlobal("fetch", vi.fn((_u: string, i?: RequestInit) => (++n === 1
    ? new Promise((_ok, no) => i?.signal?.addEventListener("abort", () => no(i.signal!.reason)))
    : Promise.resolve(Response.json({ book_ok: true, best_ask: 0.4, net_edge: 0.1, fee_at_ask: 0 })))));
  const { runAlertsNow } = await import("@/components/alerts/AlertRunner");
  const first = runAlertsNow();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(await first).toBe(0);
  expect(await runAlertsNow()).toBe(1);
  expect(insert).toHaveBeenCalledTimes(1);
});
it("the weekly summary opens My bets, a bet opens the bet", () => {
  expect(eventHref({ market_id: "weekly", side_index: null }, "/")).toBe("/bets");
  expect(eventHref({ market_id: "kalshi:X", side_index: 1 }, "/")).toBe("/m/kalshi%3AX?side=1");
  expect(eventHref({ market_id: "5", side_index: 0 }, "/markets")).toContain("/markets?m=5");
});
