// Dec 22: a Kalshi bet saved to My list with "Alert me at". Kalshi rows have no Polymarket token, so the price alert could never fire.
import { describe, expect, it } from "vitest";
import { betHref } from "@/components/market/drawer";
import { kalshiSide } from "@/lib/data/kalshi-home";
import { kalshiPaysText } from "@/lib/kalshiHome";
import { LocalRepo } from "@/lib/repo/local";
import type { AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";
import { runRules, type Deps } from "./alerts";

const NOW = new Date("2026-12-22T17:00:00Z"), nowS = NOW.getTime() / 1000;
const bet = (ask: number | null, at = nowS - 5): Market => {
  const url = "https://kalshi.com/markets/KXNFLGAME", t = "KXNFLGAME-X";
  const sides: Market["sides"] = [kalshiSide(0, "Houston", ask, undefined, t, url, at), kalshiSide(1, "Not Houston", 0.4, undefined, t, url, at)];
  return { id: `kalshi:${t}`, question: "Colts at Texans", event: "E", event_id: "kalshi:KXNFLGAME", slug: "s", url, tokens: ["", ""], category: "sports", niche: "nfl",
    market_type: "yes/no", tags: [], hours_to_close: 30, closes_at: nowS + 86_400, horizon_h: 24, volume: 1, liquidity: 0, spread: 0.01, validated: false, backtest: null, sides, best: sides[0] };
};
const rule = (o: Partial<AlertRule> = {}): AlertRule => ({ id: "r1", name: "n", enabled: true, kind: "market_price", query: null, market_id: "kalshi:KXNFLGAME-X", side_index: 0, threshold: 0.6,
  channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null, created_at: "", ...o });
const run = (m: Market, r = rule()) => runRules([r], { repo: new LocalRepo(), timeZone: "America/New_York", memory: new Map(), now: NOW,
  fetchMarkets: async () => { throw new Error("unused"); }, fetchMarket: async () => m, fetchBook: async () => { throw new Error("no Polymarket book for a Kalshi bet"); } } as Deps);

describe("price alert on a Kalshi bet", () => {
  it("fires at or under the target, with the payout the card shows", async () => {
    const [ev] = await run(bet(0.58));
    expect((ev!.payload as { message: string }).message).toContain(`Houston · pays ${kalshiPaysText(0.58)}`);
    expect(await run(bet(0.6))).toHaveLength(1);
  });
  it("stays quiet above the target, with no seller, and on a price that isn't live", async () => {
    expect(await run(bet(0.61))).toHaveLength(0);
    expect(await run(bet(null), rule({ threshold: 0.99 }))).toHaveLength(0);
    expect(await run(bet(0.5, nowS - 900))).toHaveLength(0);
  });
});

it("a Kalshi bet opens its own page, any other opens the drawer over the page you're on", () => {
  expect(betHref("kalshi:KX-1", 1, "/watchlist")).toBe("/m/kalshi%3AKX-1?side=1");
  expect(betHref("123", 0, "/watchlist", "?a=1")).toBe("/watchlist?a=1&m=123&side=0");
});
