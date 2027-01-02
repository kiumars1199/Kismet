// Marc, Dec 10 ("a filter takes 1-2 s, it should be milliseconds; a refresh takes 15-20 s"): the list no longer builds quote text it never
// shows, keeps the ladder bookkeeping to ladders more than one market can share, keeps each answer 30 s (the same for everyone), and builds
// a store's search index on the first search instead of with the store.
import { afterEach, describe, expect, it, vi } from "vitest";
import { betQuote, quotePays } from "@/lib/betFigures";
import { chanceOf, chanceP } from "@/lib/ice-home";
import { collapseLadders, collapseNumbered, ladderKey, ladderNumbers } from "@/lib/data/honest";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { freeTop, marketsPage } from "@/lib/data/respond";
import { buildStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { parse } from "@/lib/filters/url";
import type { KalshiIndexFile, Market, Side } from "@/lib/types";

const SCAN = 1_900_000_000;
type Tuple = KalshiIndexFile["rows"][number];
const row = (i: number, ask: number, start: number | null = null, topic = "sports.soccer"): Tuple =>
  [`KXSOC-26DEC${i}-T${i}`, `Team ${i} vs Team ${i + 1}`, `Team ${i}`, topic, "KXSOC", ask - 1, ask, ask, 100, SCAN + 5 * 86_400, start] as Tuple;
const base = buildStore({
  markets: { meta: { instance: "kismet", platform: "polymarket", scanned_at: SCAN, model_half_life_days: null, markets_scanned: 0, flags: 0, tiers: { best: 0, edge: 0 }, rule: { min_edge: 0.03 } } as never, markets: [] },
  flags: { meta: {} as never, flags: [] }, model: {} as never, backtest: {} as never,
});
const kalshiStore = (rows: Tuple[]) =>
  buildKalshiHomeStore(indexFromFile({ meta: { source: "Kalshi", attribution: "", fetched_at: SCAN, n: rows.length, columns: [] }, rows } as KalshiIndexFile), base);
const home = (q: string) => ({ ...parse(q), view: "flags" as const, strict_tier: true, us: false, venue: "all" as const });

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("the list's lean figures are the card's figures", () => {
  it("quotePays is betQuote's payout and chanceP is chanceOf's chance, US quote or not", () => {
    const side = (i: 0 | 1, ask: number, fee: number, fair?: number): Side =>
      ({ side_index: i, outcome: i ? "No" : "Yes", ask, fee, mid: ask, win_prob: 0.5, roi_pct: 3, edge: 0.01, ...(fair ? { fair: { prob: fair } } : {}) }) as unknown as Side;
    const sides = [side(0, 0.4, 0.01), side(1, 0.58, 0.02, 0.61), side(0, 0.995, 0.01), side(1, 0, 0)];
    const markets: (Pick<Market, "us" | "best"> | null)[] = [null];
    for (const best of sides) {
      markets.push({ best } as Market, { best, us: null } as unknown as Market);
      markets.push({ best, us: { ask: 0.37, fee: 0.012, url: "https://polymarket.us/x", roi_pct: 5, edge: 0.02 } } as unknown as Market);
      markets.push({ best, us: { ask: null, fee: null, url: "https://polymarket.us/x", roi_pct: null, edge: null } } as unknown as Market);
    }
    for (const m of markets) for (const s of sides) {
      expect(quotePays(m, s)).toBe(betQuote(m, s).pays);
      expect(chanceP(m, s)).toBe(chanceOf(m, s).p);
    }
    const ks = kalshiStore([row(1, 40), row(2, 70), row(3, 12)]);
    for (const m of ks.markets) for (const s of m.sides) {
      expect(quotePays(m, s)).toBe(betQuote(m, s).pays);
      expect(chanceP(m, s)).toBe(chanceOf(m, s).p);
    }
  });
});

describe("ladder bookkeeping", () => {
  it("tracks only keys more than one market has", () => {
    const m = (id: string, q: string) => ({ id, event_id: "e1", market_type: "spreads" as const, question: q, derived: { period: "full" }, sides: [{ outcome: "Heat" }, { outcome: "Not Heat" }] });
    const a = m("a", "Spread: Heat (-9.5)"), b = m("b", "Spread: Heat (-10.5)"), c = m("c", "Heat to win");
    const n = ladderNumbers([a, b, c] as never);
    expect(n.of(0, 0)).toBeGreaterThan(0);
    expect(n.of(1, 0)).toBe(n.of(0, 0));   // two rungs of one ladder
    expect(n.of(0, 1)).not.toBe(n.of(0, 0));
    expect(n.of(2, 0)).toBe(0);            // a ladder of one
    expect(n.count).toBe(2);
  });
});

describe("list answers are kept 30 s", () => {
  it("the same filters give the same rows; a caller's changes don't reach the next caller; pages come from one answer", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SCAN * 1000);
    const ks = kalshiStore(Array.from({ length: 30 }, (_, i) => row(i, 40 + i)));
    const a = marketsPage(ks, home("t=sports.soccer&x0=1.5&x1=3"));
    expect(a.total).toBeGreaterThan(5);
    a.rows.splice(0);   // a caller filtering its copy
    const b = marketsPage(ks, home("t=sports.soccer&x0=1.5&x1=3"));
    expect(b.rows.length).toBe(Math.min(b.total, b.page_size));
    const one = marketsPage(ks, home("t=sports.soccer&x0=1.5&x1=3&ps=1"));   // a tab count
    expect(one.total).toBe(b.total);
    expect(one.rows).toEqual(b.rows.slice(0, 1));
    expect(one.pages).toBe(b.total);
    const p2 = marketsPage(ks, home("t=sports.soccer&x0=1.5&x1=3&ps=5&pg=2"));
    expect(p2.rows.map((r) => r.market.id)).toEqual(marketsPage(ks, home("t=sports.soccer&x0=1.5&x1=3&ps=10")).rows.slice(5, 10).map((r) => r.market.id));
  });

  it("an answer is worked out again after 30 s, so a game that has started drops out", () => {
    vi.stubEnv("DATA_CLOCK", "");   // the real clock, as in production (vitest.config pins it to the scan)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SCAN * 1000);
    const ks = kalshiStore([row(1, 60, SCAN + 20), row(2, 61, SCAN + 3600)]);
    const f = home("t=sports.soccer&x0=1.5&x1=3");
    expect(marketsPage(ks, f).total).toBe(2);
    vi.setSystemTime(SCAN * 1000 + 25_000);   // game 1 started 5 s ago: the kept answer still stands
    expect(marketsPage(ks, f).total).toBe(2);
    vi.setSystemTime(SCAN * 1000 + 31_000);
    expect(marketsPage(ks, f).rows.map((r) => r.market.question)).toEqual(["Team 2 vs Team 3"]);
  });
});

describe("the search index is built on the first search", () => {
  it("a store answers searches without building its index up front", () => {
    const ks = kalshiStore([row(7, 40), row(8, 50)]);
    expect(Object.getOwnPropertyDescriptor(ks, "search")?.get).toBeTypeOf("function");
    expect(ks.search).toBe(ks.search);   // built once
    expect(marketsPage(ks, home("q=Team%207")).rows.map((r) => r.market.question)).toContain("Team 7 vs Team 8");
  });
});

const numbersOf = (markets: Parameters<typeof ladderNumbers>[0]) => { const n = ladderNumbers(markets); return markets.map((m, i) => m.sides.map((_, k) => n.of(i, k))); };
// Marc, Dec 10 (a fresh server: "Kalshi build 4.02 s", then a filter tap waited 5.7 s on "limits" behind it)
describe("the Kalshi build pauses between slices", () => {
  const ixOf = (rows: Tuple[]) => indexFromFile({ meta: { source: "Kalshi", attribution: "", fetched_at: SCAN, n: rows.length, columns: [] }, rows } as KalshiIndexFile);
  const rows = Array.from({ length: 9_000 }, (_, i) => row(i % 3_000, 20 + (i % 70), null, i % 2 ? "sports.soccer" : "sports.nba"));

  it("builds the same store as the one-go build", async () => {
    const { buildKalshiHomeStoreAsync } = await import("@/lib/data/kalshi-home");
    const one = buildKalshiHomeStore(ixOf(rows), base), sliced = await buildKalshiHomeStoreAsync(ixOf(rows), base);
    expect(sliced.markets.map((m) => [m.id, m.sides.map((s) => [s.outcome, s.ask, s.win_prob])])).toEqual(one.markets.map((m) => [m.id, m.sides.map((s) => [s.outcome, s.ask, s.win_prob])]));
    expect(numbersOf(sliced.markets)).toEqual(numbersOf(one.markets));
    const q = home("t=sports.soccer&x0=1.1&x1=1.5&s=win_prob.desc&bt=1");
    expect(marketsPage(sliced, q).rows.map((r) => r.market.id)).toEqual(marketsPage(one, q).rows.map((r) => r.market.id));
  });

  it("other work runs while it builds", async () => {
    const { buildKalshiHomeStoreAsync } = await import("@/lib/data/kalshi-home");
    let done = false, ranDuring = 0;
    const build = buildKalshiHomeStoreAsync(ixOf(rows), base).then(() => { done = true; });
    const other = async () => { while (!done) { await new Promise<void>((r) => setImmediate(r)); if (!done) ranDuring++; } };
    await Promise.all([build, other()]);
    expect(ranDuring).toBeGreaterThan(2);   // a request's await (a rate-limit check) is answered between slices, not after the whole build
  });
});

// Dec 11 ("still slow on refresh, make the first build faster"): the Kalshi build fills each market in place, keeps no per-side
// ladder memo, and builds the by-slug lookup on first use. Same store, same keys, same answers.
describe("the faster Kalshi build gives the same store", () => {
  const ixOf = (rows: Tuple[]) => indexFromFile({ meta: { source: "Kalshi", attribution: "", fetched_at: SCAN, n: rows.length, columns: [] }, rows } as KalshiIndexFile);
  const ladder = (ev: number, i: number): Tuple =>
    [`KXTOT-26DEC${ev}-T${i}`, `Team ${ev} vs Team ${ev + 1}: Total Points`, `Over ${140 + i}.5 points`, "sports.nba", "KXTOT", 30 + i, 32 + i, 32 + i, 100, SCAN + 5 * 86_400, null] as Tuple;
  const rows = [...Array.from({ length: 30 }, (_, i) => row(i, 20 + i)), ...Array.from({ length: 12 }, (_, i) => ladder(1, i)), ...Array.from({ length: 5 }, (_, i) => ladder(2, i))];

  it("two sides have the same ladder number exactly when ladderKey is the same, and 0 when no other market has it", () => {
    const { markets } = buildKalshiHomeStore(ixOf(rows), base);
    // one market with the same key on both sides, before and after another market joins it
    const both = (id: string) => ({ id, event_id: "both", market_type: "props", question: "Goals", derived: { period: "full" }, sides: [{ outcome: "Over 1" }, { outcome: "Over 2" }] });
    for (const list of [markets, [both("a"), both("b")], [both("a")]] as (typeof markets)[]) {
      const n = ladderNumbers(list), ids = new Map<string, Set<string>>(), nos = new Map<string, Set<number>>();
      list.forEach((m, i) => m.sides.forEach((s, k) => {
        const key = ladderKey(m, s);
        ids.set(key, (ids.get(key) ?? new Set()).add(m.id));
        nos.set(key, (nos.get(key) ?? new Set()).add(n.of(i, k)));
      }));
      const shared = [...ids].filter(([, x]) => x.size > 1).map(([k]) => k);
      for (const [k, x] of nos) expect([k, x.size, x.has(0)]).toEqual([k, 1, !shared.includes(k)]);
      expect(new Set(shared.map((k) => [...nos.get(k)!][0])).size).toBe(shared.length);
      expect(n.count).toBe(shared.length);
    }
  });

  it("keeps the rows collapseLadders keeps of the sorted list, twins and equal chances included", () => {
    const markets = [...buildKalshiHomeStore(ixOf([...rows, ladder(1, 3)].map((r, i) => (i % 4 ? r : (r.with(5, 40).with(6, 41) as Tuple)))), base).markets];   // a new list: the build already numbered its own, before the twin below
    markets[33]!.sides[1].twin = markets[34]!.sides[0].outcome;
    const n = ladderNumbers(markets), all = markets.map((market, i) => ({ market, side: market.sides[i % 3 ? 0 : 1]!, no: n.of(i, i % 3 ? 0 : 1) }));   // a list has one side of each bet
    const cmp = (a: (typeof all)[0], b: (typeof all)[0]) => b.side.ask - a.side.ask || (a.market.id < b.market.id ? -1 : a.market.id > b.market.id ? 1 : a.side.side_index - b.side.side_index);
    const want = collapseLadders([...all].sort(cmp));
    expect(want.length).toBeLessThan(all.length);
    expect(collapseNumbered(all, all.map((r) => r.no), cmp).sort(cmp)).toEqual(want);
  });

  it("what a tap leaves behind for the next one never changes an answer: any order of filters reads as on a new list", () => {
    const filters = [{}, { pays_min: 1.5, pays_max: 3 }, { sort: { key: "pays", dir: "desc" } }, { side: "no" }, { topics: ["sports.soccer"] }, { pays_max: 1.5 }, {}].map((f) =>
      FilterState.parse({ view: "flags", strict_tier: true, group_by_event: false, page_size: 50, ...f }));
    const used = buildKalshiHomeStore(ixOf(rows), base);
    for (const f of [...filters, ...[...filters].reverse()]) {
      const want = apply(buildKalshiHomeStore(ixOf(rows), base), f);
      expect(want.total).toBeGreaterThan(0);
      expect(apply(used, f)).toEqual(want);
    }
  });

  it("every market has its derived fields and no edge; by-slug finds each market", () => {
    const ks = buildKalshiHomeStore(ixOf(rows), base);
    for (const m of ks.markets) {
      expect(m.derived?.period).toBeDefined();
      expect(m.has_edge).toBe(false);
      expect(ks.bySlug.get(m.slug.toLowerCase())).toContain(m);
      expect(ks.byId.get(m.id)).toBe(m);
    }
  });

  it("a listed row's side carries nothing extra into JSON or a page's props", () => {
    const ks = buildKalshiHomeStore(ixOf(rows), base);
    const page = marketsPage(ks, home("x0=1.1&s=win_prob.desc&bt=1"));
    expect(page.rows.length).toBeGreaterThan(0);
    for (const r of page.rows) expect(Object.getOwnPropertySymbols(r.side)).toEqual([]);   // React rejects symbol keys in props (dev)
  });
});

describe("Free's list goes through the three payout ranges without the work nobody reads (Dec 26)", () => {
  const RANGE3 = [{ pays_min: 1.1, pays_max: 1.5 }, { pays_min: 1.5, pays_max: 3 }, { pays_min: 3 }];
  const rows = Array.from({ length: 330 }, (_, i) => row(i, 3 + ((i * 37) % 93), null, i % 3 ? "sports.soccer" : "sports.nba"));

  it("each range: the same bets, on the same side, in any order and with nothing counted", () => {
    const ks = kalshiStore(rows);
    for (const range of [...RANGE3, { pays_min: 2 }]) {
      const f = { ...home(""), ...range, page_size: Number.MAX_SAFE_INTEGER };
      for (let again = 0; again < 2; again++) {   // the second time the sides are the kept ones
        const all = apply(ks, f), quick = apply(ks, f, undefined, undefined, { quick: true, anyOrder: true });
        const ids = (p: typeof all) => p.rows.map((r) => `${r.market.id} ${r.side.side_index}`);
        expect(all.total).toBeGreaterThan(0);
        expect(quick.total).toBe(all.total);
        expect(ids(quick).sort()).toEqual(ids(all).sort());
      }
    }
  });

  it("the 3 likeliest of each range, as picked from the whole list", () => {
    const ks = kalshiStore(rows), want = new Set<string>();
    for (const range of RANGE3) {
      const list = apply(ks, { ...home(""), ...range, sort: { key: "win_prob", dir: "desc" }, page_size: Number.MAX_SAFE_INTEGER }).rows.filter((r) => !want.has(r.market.id));
      list.slice(0, 3).forEach((r) => want.add(r.market.id));
    }
    expect(want.size).toBe(9);
    expect([...freeTop(ks, home(""))].sort()).toEqual([...want].sort());
  });

  it("a page past the first 200 bets still follows on from the one before", () => {
    const ks = kalshiStore(rows), page = (n: number) => marketsPage(ks, { ...home(""), page: n, page_size: 50 });
    const first = page(1), whole = apply(ks, { ...home(""), page_size: Number.MAX_SAFE_INTEGER }).rows.map((r) => r.market.id);
    expect(first.pages).toBeGreaterThan(4);
    expect(Array.from({ length: first.pages }, (_, i) => page(i + 1).rows.map((r) => r.market.id)).flat()).toEqual(whole);
  });
});
