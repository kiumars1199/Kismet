// M2b: the honest home. While nothing validates (the scan's tiers.best is 0) the home lists real open bets in each payout range,
// ranked by chanceOf().p (sharp sportsbooks, else the market's own chance), a strike ladder is one bet, a started game is never one,
// every row's chance line names its basis, and Free gets the top 3 of each range, the same for everyone.
import { describe, expect, it } from "vitest";
import { betQuote } from "@/lib/betFigures";
import { freeView } from "@/lib/data/gate";
import { collapseLadders, HONEST_MAX_SPREAD, honestBetOk, honestList, honestSide, ladderKey } from "@/lib/data/honest";
import { buildStore, loadRaw, type Store } from "@/lib/data/store";
import { FREE_PER_RANGE } from "@/lib/entitlements";
import { apply, type Row } from "@/lib/filters/apply";
import { allRows } from "@/lib/topBets";
import { FilterState } from "@/lib/filters/state";
import { BY_CHANCE, chanceLine, chanceLineText, chanceOf, RANGES, rangePatch } from "@/lib/ice-home";
import type { Side, StoreMarket } from "@/lib/types";

const raw = await loadRaw();
const base = buildStore(raw);
/** The fixture scan as the engine writes it once it fails closed: no tier-best row. */
const closed = (s: Store, over: Partial<Store> = {}): Store => ({ ...s, meta: { ...s.meta, tiers: { best: 0, edge: s.meta.tiers?.edge ?? 0 } }, ...over });
const store = closed(base);
const home = (r: (typeof RANGES)[number], patch: Partial<FilterState> = {}) =>
  FilterState.parse({ view: "flags", ...rangePatch(r), group_by_event: false, page_size: 200, ...patch });
const list = (r: (typeof RANGES)[number], s: Store = store, patch: Partial<FilterState> = {}): Row[] => apply(s, home(r, patch)).rows;
const pays = (row: Row) => betQuote(row.market, row.side).pays!;

const side = (o: Partial<Side> = {}): Side => ({ side_index: 0, outcome: "Heat", ask: 0.7, mid: 0.7, fee: 0.01, win_prob: 0.8, win_prob_low: 0.7, edge: 0.09, edge_low: 0.05, roi_pct: 12, model_level: "niche", model_neff: 120, model_events: 40, ...o });
const mk = (id: string, question: string, sides: Side[], over: Partial<StoreMarket> = {}): StoreMarket => ({
  id, question, event: "Heat vs Celtics", event_id: "ev1", slug: "s", url: "u", tokens: ["a", "b"], category: "sports", niche: "nba", market_type: "spreads", tags: [],
  hours_to_close: 5, closes_at: base.meta.scanned_at + 5 * 3600, horizon_h: 6, volume: 1, liquidity: 1, spread: 0.02, validated: false, backtest: null,
  sides, best: sides[0]!, derived: { period: "full", city: null, temp_kind: null, crypto_window: null, frequency: [], is_live: false, recurring: false }, ...over,
} as StoreMarket);

describe("the gate", () => {
  it("honestList is the app's fail-closed signal: no tier-best row in the scan", () => {
    expect(honestList(store.meta)).toBe(true);
    expect(honestList(base.meta)).toBe(false);
    expect(honestList({ tiers: { best: 3 } })).toBe(false);
  });
  it("with something validated the home is the picks list again (the old path), not the ranked open bets", () => {
    const picks = apply(base, home(RANGES[0])).rows;
    expect(picks.length).toBeGreaterThan(0);
    for (const r of picks) expect(r.market.tier).toBe("best");
  });
});

describe("ranking by chanceOf inside a range", () => {
  for (const r of RANGES) {
    it(`${r.label}: real open bets, every payout in the range, highest chance first`, () => {
      const rows = list(r);
      expect(rows.length, "the tab has bets").toBeGreaterThan(0);
      for (const x of rows) {
        expect(pays(x)).toBeGreaterThanOrEqual(r.min - 1e-9);
        if (r.max !== undefined) expect(pays(x)).toBeLessThan(r.max);
        expect(x.market.closes_at).toBeGreaterThan(base.meta.scanned_at);
        expect(x.market.spread).toBeLessThanOrEqual(HONEST_MAX_SPREAD);
      }
      const p = rows.map((x) => chanceOf(x.market, x.side).p);
      expect(p).toEqual([...p].sort((a, b) => b - a));
    });
  }
  it("is not the tier-best list: it holds bets the scan never flagged", () => {
    const flagged = new Set(base.flags.map((m) => m.id));
    expect(list(RANGES[0]).some((x) => !flagged.has(x.market.id))).toBe(true);
  });
  it("a sharp-book chance outranks a higher market price and is what the row says", () => {
    const a = mk("a", "Will A win?", [side({ ask: 0.8, fee: 0.01, outcome: "Yes", win_prob: 0.2 }), side({ side_index: 1, outcome: "No", ask: 0.2 })], { event_id: "evA", market_type: "yes/no" });
    const b = mk("b", "Will B win?", [side({ ask: 0.78, fee: 0.01, outcome: "Yes", win_prob: 0.2, fair: { prob: 0.9, source: "sharp", books: 3, at: 1 } }), side({ side_index: 1, outcome: "No", ask: 0.2 })], { event_id: "evB", market_type: "yes/no" });
    const s = closed(base, { markets: [a, b] });
    const rows = list(RANGES[0], s);
    expect(rows.map((x) => x.market.id)).toEqual(["b", "a"]);
    expect(chanceOf(b, b.sides[0]!)).toEqual({ p: 0.9, basis: "sharp" });
    expect(chanceOf(a, a.sides[0]!).basis).toBe("market");
  });
  it("picks the side that sits in the range, and the likelier one when both do", () => {
    const m = mk("two", "Will A win?", [side({ outcome: "Yes", ask: 0.45, fee: 0.01 }), side({ side_index: 1, outcome: "No", ask: 0.52, fee: 0.01 })], { market_type: "yes/no" });
    expect(honestSide(m, { min: 1.5, max: 3 })!.outcome).toBe("No");
    const fav = mk("fav", "Will A win?", [side({ outcome: "Yes", ask: 0.8 }), side({ side_index: 1, outcome: "No", ask: 0.18 })], { market_type: "yes/no" });
    expect(honestSide(fav, { min: 1.1, max: 1.5 })!.outcome).toBe("Yes");
    expect(honestSide(fav, { min: 3 })!.outcome).toBe("No");
  });
});

describe("a started game is never a bet", () => {
  const open = mk("open", "Will A win?", [side({ outcome: "Yes", ask: 0.8 }), side({ side_index: 1, outcome: "No", ask: 0.2 })], { market_type: "yes/no", event_id: "e-open" });
  const live = mk("live", "Will B win?", [side({ outcome: "Yes", ask: 0.8 }), side({ side_index: 1, outcome: "No", ask: 0.2 })], { market_type: "yes/no", event_id: "e-live", hours_to_close: 0, derived: { ...open.derived, is_live: true } });
  const past = mk("past", "Will C win?", [side({ outcome: "Yes", ask: 0.8 }), side({ side_index: 1, outcome: "No", ask: 0.2 })], { market_type: "yes/no", event_id: "e-past", closes_at: base.meta.scanned_at - 60 });
  it("honestBetOk drops in-progress, closed and wide-spread markets", () => {
    const now = base.meta.scanned_at;
    expect(honestBetOk(open, now)).toBe(true);
    expect(honestBetOk(live, now)).toBe(false);
    expect(honestBetOk(past, now)).toBe(false);
    expect(honestBetOk({ ...open, spread: HONEST_MAX_SPREAD + 0.01 }, now)).toBe(false);
  });
  it("and the list never holds one", () => {
    const rows = list(RANGES[0], closed(base, { markets: [open, live, past] }));
    expect(rows.map((x) => x.market.id)).toEqual(["open"]);
  });
});

describe("a strike ladder is one bet", () => {
  const rung = (n: number, ask: number, over: Partial<StoreMarket> = {}) =>
    mk(`h${n}`, `Spread: Heat (-${n}.5)`, [side({ outcome: "Heat", ask }), side({ side_index: 1, outcome: "Celtics", ask: 1 - ask })], over);
  it("the key is the event, the market type and the question and outcome without their numbers", () => {
    expect(ladderKey(rung(9, 0.7), rung(9, 0.7).sides[0]!)).toBe(ladderKey(rung(10, 0.6), rung(10, 0.6).sides[0]!));
    expect(ladderKey(rung(9, 0.7), rung(9, 0.7).sides[0]!)).not.toBe(ladderKey(rung(9, 0.7), rung(9, 0.7).sides[1]!));
    expect(ladderKey(rung(9, 0.7, { event_id: "other" }), rung(9, 0.7).sides[0]!)).not.toBe(ladderKey(rung(9, 0.7), rung(9, 0.7).sides[0]!));
  });
  it("keeps the rung with the highest chance, where the ladder first appeared, and counts the rest", () => {
    const rows = [rung(9, 0.7), rung(10, 0.6), rung(11, 0.74)].map((m) => ({ market: m, side: m.sides[0]! }));
    const solo = { market: mk("x", "Will A win?", [side(), side({ side_index: 1 })], { event_id: "evX", market_type: "yes/no" }), side: side() };
    const out = collapseLadders([rows[0]!, solo, rows[1]!, rows[2]!]);
    expect(out.map((r) => r.market.id)).toEqual(["h11", "x"]);
    expect(out[0]!.moreInEvent).toBe(2);
    expect(out[1]!.moreInEvent).toBe(0);
  });
  it("in the list: BTC-style rungs collapse to one row at the best chance", () => {
    const btc = (n: number, ask: number) => mk(`b${n}`, `Bitcoin above $${n},000 on Dec 3?`, [side({ outcome: "Yes", ask }), side({ side_index: 1, outcome: "No", ask: 1 - ask })], { event_id: "btc", market_type: "yes/no", category: "crypto", niche: "bitcoin" });
    const s = closed(base, { markets: [btc(95, 0.8), btc(96, 0.74), btc(97, 0.7)] });
    const rows = list(RANGES[0], s);
    expect(rows.map((x) => x.market.id)).toEqual(["b95"]);
    expect(rows[0]!.moreInEvent).toBe(2);
    expect(apply(s, home(RANGES[0])).total).toBe(1);
  });
});

describe("the chance line", () => {
  it("says where the chance comes from, in whole percent", () => {
    expect(chanceLineText({ p: 0.7249, basis: "sharp" })).toBe("Sharp sportsbooks: 72%");
    expect(chanceLineText({ p: 0.72, basis: "market" })).toBe("Market price: 72%");
    expect(chanceLineText({ p: 0.995, basis: "market" })).not.toMatch(/\./);
  });
  it("a side with a sharp fair chance reads Sharp sportsbooks, any other reads Market price (price plus fee)", () => {
    const s = side({ ask: 0.7, fee: 0.012 });
    const m = mk("m", "Will A win?", [s, side({ side_index: 1 })], { market_type: "yes/no" });
    expect(chanceLine(m, s)).toBe("Market price: 71%");
    const sharp = { ...s, fair: { prob: 0.724, source: "sharp" as const, books: 4, at: 1 } };
    expect(chanceLine(m, sharp)).toBe("Sharp sportsbooks: 72%");
  });
  it("every row in every range has one and it is the row's own basis", () => {
    for (const r of RANGES) for (const x of list(r).slice(0, 20)) expect(chanceLine(x.market, x.side)).toMatch(/^(Sharp sportsbooks|Market price): \d{1,2}%$/);
  });
});

describe("Free gets the top 3 of each payout range, by chance, the same for everyone", () => {
  it("freeSample is at most 3 per payout range and exactly each range's first 3 by chance, over the list with no range chosen", async () => {
    const { freeSample } = await import("@/lib/data/respond");
    const free = freeView(store);
    const ids = freeSample(free, "u:a");
    const all = allRows(free, { view: "flags", strict_tier: true, sort: BY_CHANCE });
    const want = new Set<string>();
    for (const r of RANGES) all.filter((x) => pays(x) >= r.min && (r.max === undefined || pays(x) < r.max)).slice(0, FREE_PER_RANGE).forEach((x) => want.add(x.market.id));
    expect([...ids].sort()).toEqual([...want].sort());
    expect(ids.size).toBeLessThanOrEqual(FREE_PER_RANGE * RANGES.length);
    expect(ids.size).toBeGreaterThan(0);
  });
  it("is not personal: another user, another time, the same bets", async () => {
    const { freeSample } = await import("@/lib/data/respond");
    const free = freeView(store);
    expect([...freeSample(free, "u:a", 1)].sort()).toEqual([...freeSample(free, "ip:9.9.9.9", 86_400_000 * 40)].sort());
  });
  it("a range tab on the Free list is that range's top 3 (what /api/flags returns for it)", async () => {
    const { listBody } = await import("@/lib/data/respond");
    const free = freeView(store);
    for (const r of RANGES) {
      const body = (await listBody(free, home(r, { page_size: 50 }), "free", "u:a"))!;
      const want = list(r, free).slice(0, FREE_PER_RANGE).map((x) => x.market.id);
      expect(body.rows.map((x) => x.market.id)).toEqual(want);
      expect(body.honest).toBe(true);
      expect(body.free_daily).toBe(FREE_PER_RANGE);
      expect(body.total).toBe(apply(free, home(r)).total);   // "Unlock all N" counts the whole range
    }
  });
});
