// @vitest-environment jsdom
// Dec 25: one lost answer while the open tab checked prices, and its alerts stopped until the page was loaded again.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { eventHref } from "@/components/alerts/eventHref";

const rule = { id: "r", created_at: "2026-12-25T00:00:00Z", kind: "market_price", market_id: "m", side_index: 0, threshold: 0.5, enabled: true, name: "A bet", channels: [], query: null, webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null };
const insert = vi.fn(async (row: object) => ({ id: "e", fired_at: new Date().toISOString(), ...row }));
const h = vi.hoisted(() => ({ ready: Promise.resolve() as Promise<void>, me: null as null | { auth: boolean; user: { id: string } | null }, demo: false }));
vi.mock("@/lib/repo", () => ({ storeReady: () => h.ready, get DEMO_MODE() { return h.demo; }, getRepo: () => ({
  alert_rules: { list: async () => [rule], update: async () => null }, alert_events: { list: async () => [], insert }, watchlist: { list: async () => [] }, journal: { list: async () => [] },
  profile: { get: async () => ({ timezone: "UTC", odds_format: "percent", favorite_topics: [] }) },
}) }));
const side = { side_index: 0, outcome: "Yes", ask: 0.4, win_prob: 0.5, fee: 0, roi_pct: 1 };
vi.mock("@/lib/api", () => ({ fetchFlags: vi.fn(), fetchMarkets: vi.fn(), fetchRow: async () => ({ id: "m", question: "Q?", category: "sports", niche: "nfl", tags: ["nfl"], closes_at: Date.now() / 1000 + 9e5, tokens: ["t", "u"], sides: [side, side], best: side }) }));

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

// Dec 26: the check at page load ran before the account was there, found no alerts, and the next one was 2 minutes away.
it("waits for the account before it reads the alerts", async () => {
  let ready = () => {};
  h.ready = new Promise<void>((r) => { ready = r; });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ book_ok: true, best_ask: 0.4, net_edge: 0.1, fee_at_ask: 0 })));
  const { runAlertsNow } = await import("@/components/alerts/AlertRunner");
  let done = false;
  const run = runAlertsNow().finally(() => { done = true; });
  await vi.advanceTimersByTimeAsync(3_000);
  expect(done).toBe(false);
  ready();
  await run;
  h.ready = Promise.resolve();
});
it("only someone who can have alerts loads the alert check", async () => {
  vi.useRealTimers();
  vi.doMock("@/lib/me", () => ({ useMe: () => h.me }));
  vi.doMock("next/dynamic", () => ({ default: () => () => "runner" }));
  const { AlertGate } = await import("@/components/alerts/AlertGate");
  const { renderToString } = await import("react-dom/server");
  const { createElement } = await import("react");
  const shows = (me: typeof h.me, demo = false) => { h.me = me; h.demo = demo; return renderToString(createElement(AlertGate)) === "runner"; };
  expect([shows(null), shows({ auth: true, user: null }), shows({ auth: true, user: { id: "u" } }), shows({ auth: false, user: null }), shows(null, true)]).toEqual([false, false, true, true, true]);
});
