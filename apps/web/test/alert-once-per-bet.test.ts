// Dec 25: "When a new bet fits" told the same bets again every hour: the open tab forgets what it told on each page load, and only a 60-minute key
// stood in the way. A bet that dropped off its range's edge for one look and came back counted as new too.
import { expect, it } from "vitest";
import { recall, runRules, type Deps } from "@/lib/alerts";
import { LocalRepo } from "@/lib/repo/local";
import type { AlertRule } from "@/lib/repo/types";
import type { Market, Side } from "@/lib/types";

const side = (i: 0 | 1): Side => ({
  side_index: i, outcome: i ? "No" : "Jaguars", ask: 0.72, mid: 0.715, fee: 0.01, win_prob: 0.79, win_prob_low: 0.76,
  edge: 0.06, edge_low: 0.03, roi_pct: 7.2, model_level: "nmt", model_neff: 800, model_events: 190,
});
const market = (id: string): Market => ({
  id, question: `Q ${id}`, event: "E", event_id: "e", slug: "s", url: "u", tokens: ["1", "2"], category: "sports", niche: "nfl",
  market_type: "moneyline", tags: [], hours_to_close: 30, closes_at: 1795370400, horizon_h: 24, volume: 1, liquidity: 1, spread: 0.01,
  validated: true, backtest: null, sides: [side(0), side(1)], best: side(0),
});
const rule: AlertRule = { id: "r1", name: "New bets", enabled: true, kind: "preset_match", query: { v: 1 }, market_id: null, side_index: null, threshold: 3,
  channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null, created_at: "" };

function site() {
  const repo = new LocalRepo();
  let r = rule, open: string[] = [], memory: Deps["memory"] = new Map();
  const at = async (time: string) => {
    const now = new Date(`2026-12-25T${time}:00Z`), wait = recall([r], await repo.alert_events.list(), memory, now);
    const out = await runRules([r], { repo, memory, now, timeZone: "UTC", resting: (x) => wait.has(x.id), fetchBook: async () => null, fetchMarket: async (id) => market(id),
      fetchMarkets: async () => ({ rows: open.map((id) => ({ market: market(id), side: side(0) })) }) as never });
    if (out.length) r = { ...r, last_fired_at: now.toISOString() };
    return out.map((e) => e.market_id);
  };
  return { at, bets: (...ids: string[]) => { open = ids; }, reload: () => { memory = new Map(); } };
}

it("a page load never tells a bet again; one it has not told yet is told once the hour is up", async () => {
  const s = site();
  s.bets("a", "b", "c");
  expect(await s.at("10:00")).toEqual(["a", "b", "c"]);
  for (const t of ["11:30", "13:00", "20:00"]) { s.reload(); expect(await s.at(t), t).toEqual([]); }
  s.bets("a", "b", "c", "d");
  s.reload();
  expect(await s.at("20:30")).toEqual(["d"]);
});

it("page after page within the hour stays quiet: 'at most every 60 min'", async () => {
  const s = site();
  s.bets("a", "b", "c", "d", "e", "f", "g");
  expect(await s.at("10:05")).toHaveLength(3);
  for (const t of ["10:06", "10:40", "11:02"]) { s.reload(); expect(await s.at(t), t).toEqual([]); }
  s.reload();
  expect(await s.at("11:10")).toEqual(["d", "e", "f"]);
});

it("a bet that left for one look and came back is not new; a real new one is told at once", async () => {
  const s = site();
  s.bets("a");
  expect(await s.at("10:00")).toEqual(["a"]);
  s.bets();
  expect(await s.at("11:58")).toEqual([]);
  s.bets("a", "z");
  expect(await s.at("12:00")).toEqual(["z"]);
});

it("a price alert that stays true is said once a day by an open tab, as by the server; another price asks again", () => {
  const price: AlertRule = { ...rule, id: "p", kind: "market_price", market_id: "a", side_index: 0, threshold: 0.8, last_fired_at: "2026-12-25T10:00:00Z" };
  const waits = (r: AlertRule, time: string) => recall([r], [], new Map(), new Date(time)).has(r.id);
  expect(waits(price, "2026-12-25T11:30:00Z")).toBe(true);
  expect(waits(price, "2026-12-26T10:01:00Z")).toBe(false);
  expect(waits({ ...price, last_fired_at: null }, "2026-12-25T11:30:00Z")).toBe(false);   // never said, or the price was changed (newTarget)
  expect(waits({ ...price, kind: "closing_soon" }, "2026-12-25T11:30:00Z")).toBe(false);
});
