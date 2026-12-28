import { betFigures } from "@/lib/betFigures";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";
import { kalshiFee, kalshiPaysText } from "@/lib/kalshiHome";
import { LocalRepo } from "@/lib/repo/local";
import type { AlertRule } from "@/lib/repo/types";
import type { Market, Side } from "@/lib/types";
import { dedupeKey, inQuietHours, message, runRules, type Deps } from "./alerts";

const side = (i: 0 | 1): Side => ({
  side_index: i, outcome: i ? "No" : "Jaguars", ask: 0.72, mid: 0.715, fee: 0.01, win_prob: 0.79, win_prob_low: 0.76,
  edge: 0.06, edge_low: 0.03, roi_pct: 7.2, model_level: "nmt", model_neff: 800, model_events: 190,
});
const market = (id: string): Market => ({
  id, question: `Q ${id}`, event: "E", event_id: "e", slug: "s", url: "u", tokens: ["1", "2"], category: "sports", niche: "nfl",
  market_type: "moneyline", tags: [], hours_to_close: 30, closes_at: 1795370400, horizon_h: 24, volume: 1, liquidity: 1, spread: 0.01,
  validated: true, backtest: null, sides: [side(0), side(1)], best: side(0),
});
const page = (ids: string[]): MarketsResponse => ({ total: ids.length, page: 1, page_size: 50, pages: 1, rows: ids.map((id) => ({ market: market(id) as never, side: side(0) })), facets: {} as never });

function setup(ids: string[][]) {
  const repo = new LocalRepo();
  let call = 0;
  const deps: Deps = {
    repo, timeZone: "America/New_York", memory: new Map(), now: new Date("2026-11-16T12:00:00Z"),
    fetchMarkets: async () => page(ids[Math.min(call++, ids.length - 1)]!),
    fetchMarket: async (id) => market(id),
    fetchBook: async () => null,
  };
  return { repo, deps };
}
const rule = (o: Partial<AlertRule> = {}): AlertRule => ({
  id: "r1", name: "Loose", enabled: true, kind: "preset_match", query: { v: 1 }, market_id: null, side_index: null, threshold: 1,
  channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null, created_at: "", ...o,
});

afterEach(() => { vi.useRealTimers(); });
describe("alerts", () => {
  it("a bet that closes months from now says the date, not a bare weekday", () => {
    vi.useFakeTimers({ now: new Date("2026-07-20T12:00:00Z"), toFake: ["Date"] });
    expect(message(market("m"), side(0), "America/New_York")).toMatch(/ · closes Nov 22 \(125 days\)$/);
    expect(message(market("m"), side(0), "Not/AZone")).toMatch(/ · closes Nov 22 \(125 days\)$/);
  });
  it("same rule + market within cooldown creates one event", async () => {
    const { repo, deps } = setup([["a", "b"]]);
    expect(await runRules([rule()], deps)).toHaveLength(1);
    deps.memory.clear(); // even if the tab forgets what matched, dedupe_key stops a repeat
    expect(await runRules([rule()], deps)).toHaveLength(0);
    expect(await repo.alert_events.list()).toHaveLength(1);
    expect((await repo.alert_rules.list())).toHaveLength(0);
  });
  it("fires again for a newly matching market, and after the cooldown", async () => {
    const { repo, deps } = setup([["a"], ["a", "c"]]);
    await runRules([rule({ threshold: 5 })], deps);
    const second = await runRules([rule({ threshold: 5 })], deps);
    expect(second.map((e) => e.market_id)).toEqual(["c"]);
    deps.memory.clear();
    deps.now = new Date("2026-11-16T13:30:00Z");
    expect(await runRules([rule({ threshold: 5 })], deps)).toHaveLength(2);
    expect(await repo.alert_events.list()).toHaveLength(4);
  });
  it("disabled rule never fires", async () => {
    const { repo, deps } = setup([["a"]]);
    expect(await runRules([rule({ enabled: false })], deps)).toHaveLength(0);
    expect(await repo.alert_events.list()).toHaveLength(0);
  });
  it("dedupe key, quiet hours, message", () => {
    const now = new Date("2026-11-16T12:00:00Z");
    expect(dedupeKey(rule(), "m", 0, now)).toBe(`r1|m|0|${Math.floor(now.getTime() / 3_600_000)}`);
    expect(inQuietHours(rule({ quiet_hours: [22, 8] }), new Date("2026-11-16T04:00:00Z"), "America/New_York")).toBe(true);
    expect(inQuietHours(rule({ quiet_hours: [22, 8] }), new Date("2026-11-16T17:00:00Z"), "America/New_York")).toBe(false);
    // M2b: a bet that isn't a pick (every bet while nothing validates) carries the plain chance line, never an estimate
    vi.useFakeTimers({ now: new Date("2026-11-20T12:00:00Z"), toFake: ["Date"] });   // two days before it closes
    const msg = message(market("m"), side(0), "America/New_York");
    expect(msg).toMatch(/^Pays 1\.37x · Market price: \d+% · closes Sun /);
    expect(msg).not.toMatch(/estimated return|won \d+% before/);
    // a bet that passes the one pick rule (lib/data/edge.ts) says the chance to win, never a return
    const pick = message({ ...market("m"), tier: "best", execution: { verdict: "worth it" } } as never, side(0), "America/New_York");
    expect(pick).toMatch(/^Pays 1\.37x · 79% chance to win · closes Sun /);
    expect(pick).not.toMatch(/return/i);
    expect((msg + pick).toLowerCase()).not.toMatch(/bet this|pick|lock/);
    // audit, Dec 12: the alert's payout is the card's (after the fee), not 1 / price
    expect(msg).toContain(`Pays ${betFigures(side(0), { market: market("m") as never }).pays} ·`);
  });
  it("an alert's payout is the one on the bet's own card, in either odds format", () => {
    const kalshi = (ask: number) => ({ ...side(0), ask, mid: ask, fee: kalshiFee(ask) });
    for (const ask of [0.045, 0.4, 0.995]) {
      expect(message(market("kalshi:KX-1"), kalshi(ask), "UTC")).toContain(`Pays ${kalshiPaysText(ask)} ·`);
    }
    expect(message(market("kalshi:KX-1"), kalshi(0.4), "UTC", null, "american")).toContain("Pays +140 ·");   // it said +150: the fee was left out
  });
});
