// Dec 22: a Kalshi bet saved to My list with "Alert me at". Kalshi rows have no Polymarket token, so the price alert could never fire.
import { describe, expect, it } from "vitest";
import { betHref } from "@/components/market/drawer";
import { kalshiSide } from "@/lib/data/kalshi-home";
import { kalshiPaysText } from "@/lib/kalshiHome";
import { LocalRepo } from "@/lib/repo/local";
import type { AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";
import type { FilterState } from "@/lib/filters/state";
import { PRESETS } from "./alerts-presets";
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
    const p = ev!.payload as { title: string; message: string };
    expect(p.title).toContain("Houston");
    expect(p.message).toMatch(new RegExp(`^Pays ${kalshiPaysText(0.58)} · Kalshi price: 58%`));
    expect(await run(bet(0.6))).toHaveLength(1);
  });
  it("stays quiet above the target, with no seller, and on a price that isn't live", async () => {
    expect(await run(bet(0.61))).toHaveLength(0);
    expect(await run(bet(null), rule({ threshold: 0.99 }))).toHaveLength(0);
    expect(await run(bet(0.5, nowS - 900))).toHaveLength(0);
  });
});

describe("price moves on a saved Kalshi bet", () => {
  it("looks once, then alerts after 5 points from there, a slow drift included", async () => {
    const repo = new LocalRepo();
    await repo.watchlist.insert({ market_id: "kalshi:KXNFLGAME-X", side_index: 0, note: null, target_price: null, snapshot: null });
    const { id: _i, created_at: _c, ...row } = rule({ kind: "edge_change", market_id: null, side_index: null, threshold: 0, cooldown_minutes: 1, query: { _preset: "price_moves" } as never });
    await repo.alert_rules.insert(row);
    let t = NOW.getTime();
    const look = async (ask: number) => { t += 120_000; const now = new Date(t);
      return runRules(await repo.alert_rules.list(), { repo, timeZone: "America/New_York", memory: new Map(), now, fetchMarkets: async () => { throw new Error("unused"); },
        fetchMarket: async () => bet(ask, t / 1000 - 5), fetchBook: async () => null }); };
    expect(await look(0.7)).toHaveLength(0);
    expect(await look(0.73)).toHaveLength(0);
    const [ev] = await look(0.75);
    expect((ev!.payload as { message: string }).message).toContain("price 70→75%");
    expect(await look(0.73)).toHaveLength(0);
    expect(await look(0.7)).toHaveLength(1);
  });
});

describe("New likely bet in my sports", () => {
  it("asks Today's own list (Kalshi) for the user's sports; none chosen: every sport", async () => {
    const top = PRESETS.find((p) => p.id === "top_pick")!, asked: FilterState[] = [];
    const go = (favoriteTopics?: string[]) => runRules([rule({ ...top.rule, market_id: null, side_index: null, query: top.rule.query as never })], { repo: new LocalRepo(), timeZone: "America/New_York", memory: new Map(), now: NOW, favoriteTopics,
      fetchMarkets: async (q) => { asked.push(q); return { total: 1, page: 1, page_size: 50, pages: 1, facets: {} as never, rows: [{ market: bet(0.7) as never, side: bet(0.7).sides[0] }] }; }, fetchMarket: async () => null, fetchBook: async () => null });
    expect(await go(["sports.nfl"])).toHaveLength(1);
    await go([]);
    expect(asked.map((q) => [q.venue, q.topics, q.favorites_only])).toEqual([["kalshi", ["sports.nfl"], undefined], ["kalshi", undefined, undefined]]);
  });
});

it("an alert made from a view with \"My list only\" on asks for the saved bets still open, on the side saved (Jan 1: it matched nothing, ever)", async () => {
  const asked: FilterState[] = [], s = NOW.getTime() / 1000;
  const go = async (saved: [string, 0 | 1, number][]) => {
    const repo = new LocalRepo();
    for (const w of await repo.watchlist.list()) await repo.watchlist.remove(w.id);
    for (const [market_id, side_index, closes_at] of saved) await repo.watchlist.insert({ market_id, side_index, note: null, target_price: null, snapshot: { closes_at } as never });
    await runRules([rule({ kind: "preset_match", market_id: null, side_index: null, threshold: 5, query: { view: "flags", strict_tier: true, watchlisted_only: true } as never })], { repo, timeZone: "America/New_York", memory: new Map(), now: NOW,
      fetchMarkets: async (q) => { asked.push(q); return { total: 0, page: 1, page_size: 50, pages: 1, facets: {} as never, rows: [] }; }, fetchMarket: async () => null, fetchBook: async () => null });
  };
  await go([["kalshi:A", 1, s + 3600], ["kalshi:OVER", 0, s - 9 * 86_400]]);
  await go([]);
  expect(asked.map((q) => [q.venue, q.ids, q.watchlisted_only])).toEqual([["kalshi", ["kalshi:A~1"], undefined], ["kalshi", ["none"], undefined]]);
});

it("an alert on a search from All bets finds Kalshi's bets too, each once (Dec 30: only the other site's)", async () => {
  const go = async (query: object, kalshiData = true) => { const asked: string[] = [], other = { ...bet(0.6), id: "123" };
    const found = await runRules([rule({ kind: "preset_match", market_id: null, side_index: null, threshold: 5, query: query as never })], { repo: new LocalRepo(), timeZone: "America/New_York", memory: new Map(), now: NOW,
      fetchMarkets: async (q) => { asked.push(q.venue); const m = q.venue === "kalshi" && kalshiData ? bet(0.7) : other; return { total: 1, page: 1, page_size: 50, pages: 1, facets: {} as never, rows: [{ market: m as never, side: m.sides[0] }] }; }, fetchMarket: async () => null, fetchBook: async () => null });
    return { asked, found: found.map((e) => e.market_id) }; };
  expect(await go({ q: "lakers" })).toEqual({ asked: ["kalshi", "all"], found: [bet(0.7).id, "123"] });
  expect((await go({ q: "lakers" }, false)).found).toEqual(["123"]);   // no Kalshi data: the server answers both with the same list
  expect((await go({ q: "lakers", venue: "polymarket" })).asked).toEqual(["polymarket"]);
  expect((await go({ topics: ["sports.nba"] })).asked).toEqual(["all"]);   // no search: that page lists the one site too
});

it("a Kalshi bet opens its own page, any other opens the drawer over the page you're on", () => {
  expect(betHref("kalshi:KX-1", 1, "/watchlist")).toBe("/m/kalshi%3AKX-1?side=1");
  expect(betHref("123", 0, "/watchlist", "?a=1")).toBe("/watchlist?a=1&m=123&side=0");
});
