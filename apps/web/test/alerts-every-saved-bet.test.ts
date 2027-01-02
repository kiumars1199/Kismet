// Dec 25: an alert on "any bet in My list" looked at the first 20 in the list, finished ones included, so past 20 saved bets the rest got no alert,
// and an open tab asked about a decided bet again every 2 minutes for good.
import { describe, expect, it, vi } from "vitest";
import { runRules, savedOpen, savedOver, type Deps } from "@/lib/alerts";
import type { AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";

const NOW = new Date("2026-12-01T12:00:00Z"), at = NOW.getTime() / 1000, H = 3600, D = 86_400;
const w = (id: string, closes: number | null) => ({ market_id: id, side_index: 0 as const, snapshot: closes === null ? null : { closes_at: closes } });
const many = (n: number, id: string, closes: (i: number) => number) => Array.from({ length: n }, (_, i) => w(`${id}${i}`, closes(i)));

describe("which saved bets are looked at", () => {
  it("open ones soonest first, over ones gone, unknown dates first, one just past its date last (it may have been put off)", () => {
    const list = [w("old", at - 9 * D), w("late", at + 9 * D), w("put-off", at - H), w("soon", at + H), w("?", null), w("soon", at + H)];
    expect(savedOpen(list, NOW)).toEqual(["?", "soon", "late", "put-off"]);
    expect(savedOpen(list, NOW, 24)).toEqual(["?", "soon", "put-off"]);
  });
  it("for a decided bet: the latest over first, nothing older than two weeks, then the open ones", () => {
    expect([...new Set(savedOver([w("open", at + D), w("old", at - 20 * D), w("d3", at - 3 * D), w("d1", at - D)], NOW))]).toEqual(["d1", "d3", "open"]);
  });
});

const rule = (o: Partial<AlertRule>): AlertRule => ({ id: "r", enabled: true, kind: "closing_soon", name: "x", query: null, market_id: null, side_index: null, threshold: 1, channels: [], cooldown_minutes: 60, quiet_hours: null, webhook_url: null, last_fired_at: null, created_at: "", user_id: "u", ...o }) as AlertRule;
const side = (i: 0 | 1) => ({ side_index: i, outcome: i ? "No" : "Yes", ask: 0.5, win_prob: 0.5 });
const run = async (r: AlertRule, list: ReturnType<typeof w>[], extra: Partial<Deps> = {}) => {
  const insert = vi.fn(async (e: object) => ({ id: "e", ...e })), looked: string[] = [];
  const closes = new Map(list.map((x) => [x.market_id, x.snapshot?.closes_at ?? at + D]));
  const fetchMarket = async (id: string) => { looked.push(id); return { id, question: id, niche: "nfl", tags: ["nfl"], category: "sports", closes_at: closes.get(id), sides: [side(0), side(1)], best: side(0), tokens: ["a", "b"] } as unknown as Market; };
  await runRules([r], { repo: { journal: { list: async () => [] }, watchlist: { list: async () => list }, alert_events: { insert }, alert_rules: { update: async () => null } }, now: NOW, timeZone: "UTC", memory: new Map(), fetchMarket, fetchMarkets: async () => ({ rows: [] }), fetchBook: async () => null, ...extra } as unknown as Deps);
  return { told: insert.mock.calls.map(([e]) => (e as { market_id: string }).market_id), looked };
};

it("a bet closing within the hour is told, however many finished or far-off bets are saved before it", async () => {
  const list = [...many(30, "over", (i) => at - (i + 3) * D), ...many(30, "far", (i) => at + (i + 9) * D), w("now", at + H / 2)];
  const { told, looked } = await run(rule({}), list);
  expect(told).toEqual(["now"]);
  expect(looked).toEqual(["now"]);   // and nothing is asked about the other sixty
});

it("\"closes soon\" is about the side they saved, also when only the bet was saved and the side is in what was kept with it (Dec 26)", async () => {
  const sides: number[] = [];
  const insert = vi.fn(async (e: object) => { sides.push((e as { side_index: number }).side_index); return { id: "e", ...e }; });
  const list = [{ ...w("a", at + H / 2), side_index: 1 as const }, { ...w("b", at + H / 2), side_index: null, snapshot: { closes_at: at + H / 2, saved_side: 1 } }, w("c", at + H / 2)];
  await run(rule({}), list as never, { repo: { journal: { list: async () => [] }, watchlist: { list: async () => list }, alert_events: { insert }, alert_rules: { update: async () => null } } as never });
  expect(sides).toEqual([1, 1, 0]);   // the better side is 0
});

it("a decided bet is told once, then never asked about again; the next ones get their turn", async () => {
  const list = many(30, "over", (i) => at - (i + 1) * H);
  const fetchSettlement = vi.fn(async (_id: string) => ({ resolved: true, winner_side_index: 0 as const, closing_prices: [null, null] as [null, null] }));
  const r = rule({ kind: "settled" });
  const first = await run(r, list, { fetchSettlement });
  expect(first.told).toHaveLength(20);
  fetchSettlement.mockClear();
  const second = await run(r, list, { fetchSettlement, told: new Set(first.told.map((id) => `r|${id}`)) });
  expect(second.told).toEqual(list.slice(20).map((x) => x.market_id));
  expect(fetchSettlement).toHaveBeenCalledTimes(10);
  fetchSettlement.mockClear();
  await run(rule({ kind: "settled", market_id: "over0" }), [], { fetchSettlement, told: new Set(["r|over0"]) });
  expect(fetchSettlement).not.toHaveBeenCalled();
});

it("an open tab asks about all of them in one request, and an answer that leaves one out tells nothing about it", async () => {
  const list = many(12, "over", (i) => at - (i + 1) * H);
  const won = { resolved: true, winner_side_index: 0 as const, closing_prices: [null, null] as [null, null] };
  const fetchSettlements = vi.fn(async (ids: string[]) => Object.fromEntries(ids.slice(1).map((id) => [id, won])));
  const { told } = await run(rule({ kind: "settled" }), list, { fetchSettlements });
  expect(fetchSettlements).toHaveBeenCalledExactlyOnceWith(list.map((x) => x.market_id));
  expect(told).toEqual(list.slice(1).map((x) => x.market_id));
  fetchSettlements.mockClear();
  await run(rule({ kind: "settled" }), [], { fetchSettlements });
  expect(fetchSettlements).not.toHaveBeenCalled();   // nothing saved: nothing asked
  fetchSettlements.mockRejectedValueOnce(new Error("offline"));
  expect((await run(rule({ kind: "settled" }), list, { fetchSettlements })).told).toEqual([]);
});
