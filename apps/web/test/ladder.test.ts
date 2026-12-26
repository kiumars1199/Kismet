// T-cov3: ladders. With the ladder on (ld=1), Best bets keeps one bet per event (its top by rank) plus moreInEvent, so a
// card can say "+N more in this event"; the event view keeps every bet. The flat list and the grouped page agree. Off by
// default until engine/precompute.py counts mirror it (counts.json, top.json) and the cards show "+N more".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreMarket } from "@/lib/types";

vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/server")>()), authEnabled: () => false, getUser: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));

const { buildStore, loadRaw } = await import("@/lib/data/store");
const { bestBetsQuery, bestBetsRows } = await import("@/lib/data/counts");
const { parse, serialize } = await import("@/lib/filters/url");
const { eventBody, listBody } = await import("@/lib/data/respond");
const { byRank, hasEdge, ladder } = await import("@/lib/data/edge");
const { apply, nowFor } = await import("@/lib/filters/apply");

const m = (id: string, event_id: string, roi: number, closes = 100): { market: StoreMarket } =>
  ({ market: { id, event_id, closes_at: closes, best: { roi_pct: roi } } as unknown as StoreMarket });

describe("ladder()", () => {
  it("one row per event, the event's top by rank, with the count of the others", () => {
    const out = ladder([m("a1", "A", 5), m("b1", "B", 9), m("a2", "A", 7), m("a3", "A", 7, 50), m("c1", "C", 1)]);
    expect(out.map((r) => [r.market.id, r.moreInEvent])).toEqual([["a3", 2], ["b1", 0], ["c1", 0]]);   // a3: same return as a2, closes earlier
  });
  it("the event keeps its place in the page order; an empty list stays empty", () => {
    expect(ladder([m("b1", "B", 1), m("a1", "A", 9), m("b2", "B", 3)]).map((r) => r.market.id)).toEqual(["b2", "a1"]);
    expect(ladder([])).toEqual([]);
  });
});

const LD = { ladder: true } as const;

// the ladder is a server flag (KISMET_LADDER=1, lib/data/edge.ts ladderOn): on for every test below unless it says otherwise
beforeEach(() => void vi.stubEnv("KISMET_LADDER", "1"));
afterEach(() => void vi.unstubAllEnvs());

describe("Best bets with the ladder on is a ladder of the store's ranked list", async () => {
  const store = buildStore(await loadRaw());
  const now = nowFor(store);
  // every bet with an edge that passes the default Best bets filters (40% floor, all venues): the list before ladders
  const all = store.flags.filter((x) => hasEdge(x, now) && x.best.win_prob >= 0.4);
  const byEvent = new Map<string, StoreMarket[]>();
  for (const x of all) byEvent.set(x.event_id, [...(byEvent.get(x.event_id) ?? []), x]);

  it("one row per event, and every bet is accounted for: rows + moreInEvent = the bets with an edge", () => {
    const rows = bestBetsRows(store, LD);
    expect(new Set(rows.map((r) => r.market.event_id)).size).toBe(rows.length);
    expect(rows.length).toBe(byEvent.size);
    expect(rows.reduce((n, r) => n + 1 + r.moreInEvent!, 0)).toBe(all.length);
    expect(Math.max(...rows.map((r) => r.moreInEvent!))).toBeGreaterThan(0);   // the fixture has ladders
  });

  it("the listed bet is the event's top by rank, whatever the sort", () => {
    for (const sort of [undefined, { key: "closes", dir: "asc" }, { key: "pays", dir: "desc" }] as const) {
      for (const r of bestBetsRows(store, sort ? { ...LD, sort } : LD)) {
        const top = [...byEvent.get(r.market.event_id)!].sort(byRank)[0]!;
        expect(r.market.id, `${sort?.key} ${r.market.event_id}`).toBe(top.id);
        expect(r.moreInEvent).toBe(byEvent.get(r.market.event_id)!.length - 1);
      }
    }
  });

  it("the grouped page and the flat list agree; a group holds its one bet and sizes the event", async () => {
    const flat = bestBetsRows(store, LD);
    const grouped = apply(store, { ...bestBetsQuery(LD), page: 1, page_size: 200 });
    expect(grouped.total).toBe(flat.length);
    expect(grouped.total_groups).toBe(flat.length);
    for (const g of grouped.groups!) {
      expect(g.rows).toHaveLength(1);
      expect(g.size).toBe(1 + g.rows[0]!.moreInEvent!);
    }
    const api = (await listBody(store, bestBetsQuery({ ...LD, group_by_event: false, page_size: 200 }), "pro", "k"))!;
    expect(api.rows.map((r) => [r.market.id, r.moreInEvent])).toEqual(flat.slice(0, 200).map((r) => [r.market.id, r.moreInEvent]));
  });

  it("the event view keeps every bet, the listed one first", () => {
    for (const r of bestBetsRows(store, LD).filter((x) => x.moreInEvent! > 0)) {
      const body = eventBody(store, store.byEvent.get(r.market.event_id)!, "premium")!;
      const flagged = body.markets.filter((x) => hasEdge(x));
      expect(flagged.length).toBeGreaterThanOrEqual(1 + r.moreInEvent!);
      expect(body.markets[0]!.id).toBe(r.market.id);
    }
  });

  it("All markets is not laddered, even with ld=1", () => {
    const page = apply(store, { ...bestBetsQuery(LD), view: "markets", group_by_event: false, page: 1, page_size: 200 });
    expect(page.rows.every((r) => r.moreInEvent === undefined)).toBe(true);
  });

  it("off by default: the list is every bet, as before; ld=1 round-trips through the URL", () => {
    const rows = bestBetsRows(store);
    expect(rows.length).toBe(all.length);
    expect(rows.every((r) => r.moreInEvent === undefined)).toBe(true);
    expect(bestBetsQuery().ladder).toBe(false);
    expect(serialize(bestBetsQuery(LD)).get("ld")).toBe("1");
    expect(parse(new URLSearchParams("view=flags&ld=1")).ladder).toBe(true);
    expect(parse(new URLSearchParams("view=flags")).ladder).toBe(false);
  });
});

describe("ld=1 needs the server flag (KISMET_LADDER=1)", async () => {
  const store = buildStore(await loadRaw());
  const flat = (env: string | undefined) => {
    if (env === undefined) vi.unstubAllEnvs(); else vi.stubEnv("KISMET_LADDER", env);
    return bestBetsRows(store, LD);
  };
  it("without the flag, ld=1 changes nothing: every bet listed, no moreInEvent", () => {
    const base = bestBetsRows(store);
    for (const env of [undefined, "", "0", "true"]) {
      const rows = flat(env);
      expect(rows.map((r) => [r.market.id, r.side.side_index]), `KISMET_LADDER=${env}`).toEqual(base.map((r) => [r.market.id, r.side.side_index]));
      expect(rows.every((r) => r.moreInEvent === undefined)).toBe(true);
    }
  });
  it("a visitor's URL cannot set it: ld=1 parses, the page is still unladdered", () => {
    vi.unstubAllEnvs();
    const q = parse(new URLSearchParams("view=flags&ld=1"));
    expect(q.ladder).toBe(true);
    const page = apply(store, { ...q, group_by_event: false, page: 1, page_size: 500 });
    expect(page.rows.every((r) => r.moreInEvent === undefined)).toBe(true);
    expect(page.total).toBe(apply(store, { ...q, ladder: false, group_by_event: false, page: 1, page_size: 500 }).total);
  });
  it("with the flag on, the same ask ladders the list", () => {
    expect(flat("1").every((r) => r.moreInEvent !== undefined)).toBe(true);
    expect(flat("1").length).toBeLessThan(bestBetsRows(store).length);
  });
});
