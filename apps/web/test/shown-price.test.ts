// Gate 2 blocker: a Best bet is judged at the price the user pays on its venue (the Polymarket US quote on a US card). The rule lives
// once, in lib/data/edge.ts (hasEdge → edgeAtShownPrice), so the list, detail, Check, combos, the digest and /api/flags all agree:
// a US card with no US edge is no Best bet anywhere, whatever its international edge.
import { describe, expect, it } from "vitest";
import { getStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { edgeAtShownPrice, edgeList, hasEdge, sideHasEdge } from "@/lib/data/edge";
import { betQuote } from "@/lib/betFigures";
import { buildCheck } from "@/lib/check/response";
import { browseCombos, COMBO_PAYS } from "@/lib/data/combos";
import { digestBets } from "@/lib/email/digest-bets";
import { GET as flagsRoute } from "@/app/api/flags/route";
import { RANGES, rangePatch, rowFigures } from "@/lib/ice-home";
import type { StoreMarket } from "@/lib/types";

/** Tier-best rows the engine flagged on the international price whose Polymarket US quote has no edge (e.g. 6676792). */
const noUsEdge = (ms: StoreMarket[]) => ms.filter((m) => m.tier === "best" && m.us != null && !(typeof m.us.edge === "number" && m.us.edge > 0));

describe("edge at the shown price: the one rule", () => {
  it("a US card with no US edge has no edge; a US card with one does; a bet off Polymarket US keeps the engine's tier", () => {
    const base = { tier: "best" as const, execution: { verdict: "worth it" } };
    expect(edgeAtShownPrice({ us: { edge: -0.01 } })).toBe(false);
    expect(edgeAtShownPrice({ us: { edge: null } })).toBe(false);
    expect(edgeAtShownPrice({ us: { edge: 0.09 } })).toBe(true);
    expect(edgeAtShownPrice({ us: null })).toBe(true);
    expect(hasEdge({ ...base, us: { edge: -0.01 } } as never)).toBe(false);
    expect(hasEdge({ ...base, us: { edge: 0.05 } } as never)).toBe(true);
  });

  it("the fixture holds tier-best rows with no US edge (6676792 among them), and every surface drops them", async () => {
    const store = await getStore();
    const bad = noUsEdge(store.flags);
    expect(bad.length).toBeGreaterThan(0);
    expect(bad.map((m) => m.id)).toContain("6676792");
    const ids = new Set(bad.map((m) => m.id));

    // detail (/m) and Check (/check): not a pick on any side
    for (const m of bad) {
      for (const s of m.sides) {
        expect(sideHasEdge(m, s), `detail ${m.id}`).toBe(false);
        expect(buildCheck(m, s.side_index as 0 | 1, undefined, 10)!.has_edge, `check ${m.id}`).toBe(false);
      }
    }
    // Check at the card's price: 6674197 is on Polymarket US with no US price, so there is nothing to buy and nothing to rate
    const noPrice = store.byId.get("6674197")!;
    expect(buildCheck(noPrice, noPrice.best.side_index as 0 | 1, undefined, 10)!.sides.find((x) => x.index === noPrice.best.side_index)!.base.buyable).toBe(false);
    const usPriced = store.byId.get("6676792")!;
    const ub = buildCheck(usPriced, usPriced.best.side_index as 0 | 1, undefined, 10)!.sides.find((x) => x.index === usPriced.best.side_index)!.base;
    expect([ub.venue, ub.buyable, ub.ask]).toEqual(["us", true, usPriced.us!.ask]);
    // the ranked list (Search ranks, combo legs) and the Best bets list without strict_tier (/api/flags without bt)
    expect(edgeList(store).some((m) => ids.has(m.id))).toBe(false);
    const list = apply(store, FilterState.parse({ view: "flags", tier: "best", us: false, page_size: 200 }));
    expect(list.rows.some((r) => ids.has(r.market.id))).toBe(false);
    const res = await flagsRoute(new Request("http://test/api/flags?ps=200"));
    const body = (await res.json()) as { rows: { market: { id: string } }[] };
    expect(body.rows.length).toBeGreaterThan(0);
    expect(body.rows.some((r) => ids.has(r.market.id))).toBe(false);

    // combos: every leg is a Best bet at its shown price
    for (const g of browseCombos(store, COMBO_PAYS[0])) {
      for (const c of g.combos) for (const l of c.items) expect(ids.has(l.market_id), `combo leg ${l.market_id}`).toBe(false);
    }
    // the morning digest
    const bets = await digestBets({ live: store, free: store }, "premium", "u-paid", []);
    expect(bets.length).toBeGreaterThan(0);
    expect(bets.some((b) => ids.has(b.id))).toBe(false);
  });

  it("every Best bets row (home ranges, by payout) has our chance above its shown price, and its payout in its tab", async () => {
    const store = await getStore();
    for (const r of RANGES) {
      const page = apply(store, FilterState.parse({ view: "flags", us: false, group_by_event: false, page_size: 200, ...rangePatch(r) }));
      for (const row of page.rows) {
        const q = betQuote(row.market, row.side);
        expect(row.side.win_prob, `${row.market.id} chance vs shown price`).toBeGreaterThan(q.ask! + (q.fee ?? 0));
        expect(q.pays!, `${row.market.id} ${rowFigures(row.market, row.side).pays} in ${r.label}`).toBeGreaterThanOrEqual(r.min);
        if (r.max !== undefined) expect(q.pays!).toBeLessThan(r.max);
      }
    }
    const pay = apply(store, FilterState.parse({ view: "flags", us: false, group_by_event: false, page_size: 200, sort: { key: "pays", dir: "desc" }, win_prob_min: 0, strict_tier: true }));
    for (const row of pay.rows) { const q = betQuote(row.market, row.side); expect(row.side.win_prob).toBeGreaterThan(q.ask! + (q.fee ?? 0)); }
  });
});
