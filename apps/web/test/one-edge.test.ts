// T-cov2: one definition of "has an edge" (tier best, price check "worth it" or "thin", open), read the same way by every
// surface. The bug it pins: the live Bitcoin event (test/fixtures/crypto-edge.json, scan 2026-12-01 07:08Z) had seven
// tier-"edge" rows with edge > 0. All markets and search cards called them "Better price than usual", while Best bets
// said Crypto "(0 now)". Same input, so every surface must agree on which rows have an edge.
import { describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";
import type { RawData, Store } from "@/lib/data/store";
import type { Flag, Market, StoreMarket } from "@/lib/types";
import btc from "./fixtures/crypto-edge.json";

vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/server")>()), authEnabled: () => false, getUser: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));

const { buildStore, loadRaw } = await import("@/lib/data/store");
const { bestBetsQuery, bestBetsRows } = await import("@/lib/data/counts");
const { _setReprice, listBody, marketsPage } = await import("@/lib/data/respond");
const { buildParlays } = await import("@/lib/data/parlays");
const { entityOf } = await import("@/lib/data/suggest");
const { browseCombos, suggestCombos, COMBO_PAYS } = await import("@/lib/data/combos");
const { buildCheck } = await import("@/lib/check/response");
const { betFigures } = await import("@/lib/betFigures");
const { apply } = await import("@/lib/filters/apply");
const { FilterState } = await import("@/lib/filters/state");

const BTC = new Set((btc.flags as { id: string }[]).map((f) => f.id));
// One Bitcoin rung made tier best (synthetic), so Crypto has one real Best bet and the test checks both directions.
const PROMOTED = "7468882";

async function store(): Promise<Store> {
  const raw: RawData = await loadRaw();
  const flags = (btc.flags as unknown as Flag[]).map((f) => (f.id === PROMOTED ? { ...f, tier: "best" as const } : f));
  return buildStore({
    ...raw,
    markets: { ...raw.markets, markets: [...raw.markets.markets, ...(btc.markets as unknown as Market[])] },
    flags: { ...raw.flags, flags: [...raw.flags.flags, ...flags] },
  });
}

const ALL = { page_size: 200, group_by_event: false, win_prob_min: 0 } as const;
/** Every row of a paid list, page by page (the API caps a page at 200). */
async function allRows(s: Store, f: Record<string, unknown>): Promise<ApiRow[]> {
  const out: ApiRow[] = [];
  for (let page = 1; ; page++) {
    const body = await listBody(s, FilterState.parse({ ...f, ...ALL, page }), "pro", "k");
    if (!body) return out;
    out.push(...body.rows);
    if (page >= body.pages) return out;
  }
}
/** The Best bets list with no chance floor and every venue: the set "has an edge" must equal. */
const edgeIds = (s: Store) => new Set(bestBetsRows(s, { win_prob_min: 0 }).map((r) => r.market.id));
const onBest = (r: ApiRow) => r.side.side_index === r.market.best.side_index;

describe("one definition of has an edge, on every surface", async () => {
  const s = await store();
  const edges = edgeIds(s);

  it("the Bitcoin tier-edge rows are not Best bets; the promoted one is", () => {
    expect(edges.has(PROMOTED)).toBe(true);
    for (const id of BTC) if (id !== PROMOTED) expect(edges.has(id), id).toBe(false);
    // Best bets' Crypto facet counts the one Best bet (with the default 40% floor; every rung is above it)
    expect(apply(s, { ...bestBetsQuery(), page: 1, page_size: 10 }).facets.categories.crypto).toBe(1);
  });

  it("All markets: has_edge and the card's verdict match the Best bets list (the Bitcoin bug)", async () => {
    const rows = (await allRows(s, { view: "markets", categories: ["crypto"] })).filter((r) => BTC.has(r.market.id));
    expect(rows.length).toBeGreaterThanOrEqual(BTC.size);
    for (const r of rows) {
      const want = edges.has(r.market.id) && onBest(r);
      expect(!!r.market.has_edge && onBest(r), r.market.id).toBe(want);
      expect(betFigures(r.side, { market: r.market }).verdict.tone === "up", `${r.market.id} verdict`).toBe(want);
    }
  });

  it("All markets over the whole store: a card says 'Better price than usual' only on a Best bets row", async () => {
    let up = 0, usGone = 0;
    for (const r of await allRows(s, { view: "markets" })) {
      const f = betFigures(r.side, { market: r.market });
      const isUp = f.verdict.tone === "up";
      up += +isUp;
      expect(!!r.market.has_edge, r.market.id).toBe(edges.has(r.market.id));
      if (isUp) expect(edges.has(r.market.id) && onBest(r), r.market.id).toBe(true);   // never "up" off the list
      else if (edges.has(r.market.id) && onBest(r)) {
        // the one exception: a Best bet shown on its Polymarket US card, where the edge is gone at the US price
        expect(f.quote.venue, r.market.id).toBe("us");
        expect(f.quote.edge!, r.market.id).toBeLessThanOrEqual(0);
        usGone++;
      }
    }
    expect(up + usGone).toBe(edges.size);
  });

  it("Free (banded) cards agree too", async () => {
    // Free gets page 1 only; sorted by edge, the Bitcoin rungs lead it
    const body = (await listBody(s, FilterState.parse({ view: "markets", categories: ["crypto"], ...ALL, page: 1, sort: { key: "edge", dir: "desc" } }), "free", "k"))!;
    const rows = body.rows.filter((x) => BTC.has(x.market.id));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(betFigures(r.side, { market: r.market }).verdict.tone === "up", r.market.id).toBe(edges.has(r.market.id) && onBest(r));
    }
  });

  it("Combos: every leg has an edge", () => {
    const legs = [...suggestCombos(s), ...COMBO_PAYS.flatMap((p) => browseCombos(s, p))].flatMap((g) => g.combos.flatMap((c) => c.items));
    expect(legs.length).toBeGreaterThan(0);
    for (const l of legs) expect(edges.has(l.market_id), l.market_id).toBe(true);
  });

  it("Check: has_edge on the market's own side matches the list; never on the other side", () => {
    const ms = [...BTC, ...[...edges].slice(0, 20), ...s.markets.slice(0, 40).map((m) => m.id)].map((id) => s.byId.get(id)!);
    for (const m of ms) {
      for (const side of m.sides) {
        const c = buildCheck(m, side.side_index, undefined, 10)!;
        expect(c.has_edge, `${m.id}:${side.side_index}`).toBe(edges.has(m.id) && side.side_index === m.best.side_index);
      }
    }
  });

  it("Parlays: a leg is marked 'Best bet' only when it has an edge, even with lower-confidence bets turned on", () => {
    for (const [lo, hi] of [[2, 3], [3, 5], [5, 10]] as const) {
      const ps = buildParlays(s, FilterState.parse({ view: "flags", tier: "all", pays_min: lo, pays_max: hi }));
      for (const l of ps.flatMap((p) => p.items)) expect(l.value, l.market_id).toBe(edges.has(l.market_id) && s.byId.get(l.market_id)!.best.side_index === l.side_index);
    }
  });

  it("Search: 'bitcoin' results carry the same has_edge and verdict", async () => {
    const rows = (await allRows(s, { view: "markets", q: "bitcoin" })).filter((r) => BTC.has(r.market.id));
    expect(rows.length).toBe(marketsPage(s, FilterState.parse({ view: "markets", q: "bitcoin", ...ALL, page: 1 })).rows.filter((r) => BTC.has(r.market.id)).length);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const want = edges.has(r.market.id) && onBest(r);
      expect(!!r.market.has_edge, r.market.id).toBe(edges.has(r.market.id));
      expect(betFigures(r.side, { market: r.market }).verdict.tone === "up", r.market.id).toBe(want);
    }
  });

  it("Search suggestions: an entity's 'best' return comes from its Best bets only", () => {
    const rows = [...BTC].map((id) => s.byId.get(id)!);
    const e = entityOf(rows, true);
    expect(e.count).toBe(rows.length);
    expect(e.best_roi).toBe(s.byId.get(PROMOTED)!.best.roi_pct);   // not the higher return of a tier-edge rung
    expect(Math.max(...rows.map((m) => m.best.roi_pct))).toBeGreaterThan(e.best_roi!);
    expect(entityOf(rows.filter((m) => m.id !== PROMOTED), true).best_roi).toBeNull();
  });

  it("at live prices: a Best bet that loses its tier loses has_edge and the 'up' verdict in All markets", async () => {
    const m = s.byId.get(PROMOTED)!;
    const token = m.tokens![m.best.side_index]!;
    _setReprice(async (tokens) => new Map(tokens.includes(token) ? [[token, { at: 42, ask: 0.97, bid: 0.96 }]] : []));
    try {
      const rows = (await allRows(s, { view: "markets", categories: ["crypto"] })).filter((r) => r.market.id === PROMOTED);
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) {
        expect(r.market.has_edge, "has_edge after re-pricing").toBe(false);
        expect(betFigures(r.side, { market: r.market }).verdict.tone).not.toBe("up");
      }
    } finally {
      _setReprice(null);
    }
  });

  it("at live prices: a market row that is not a flag never turns into a Best bet", async () => {
    // markets.json rows carry a price check without being flags; re-pricing used to read "execution, no tier" as tier best
    const plain = s.markets.find((x) => x.execution && !x.tier && !s.flagsById.has(x.id) && x.best.edge > 0.03 && x.best.mid < 0.9 && x.best.mid > 0.1 && x.best.edge_low > 0)!;
    expect(plain, "a non-flag market row with a price check").toBeTruthy();
    const token = plain.tokens![plain.best.side_index]!;
    _setReprice(async (tokens) => new Map(tokens.includes(token) ? [[token, { at: 42, ask: plain.best.ask, bid: plain.best.ask - 0.01 }]] : []));
    try {
      const rows = (await allRows(s, { view: "markets", q: plain.question })).filter((r) => r.market.id === plain.id);
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) {
        expect(r.market.tier, "no tier from re-pricing").toBeUndefined();
        expect(!!r.market.has_edge).toBe(false);
      }
    } finally {
      _setReprice(null);
    }
  });
});

// the type the cards read: has_edge rides on the market row
const _typeCheck = (m: StoreMarket): boolean | undefined => m.has_edge;
void _typeCheck;
