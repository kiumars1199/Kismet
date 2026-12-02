// Gate 2 blocker: a Best bet row shows the price the user pays on its venue (the Polymarket US quote on a US card), so the edge, the
// payout range and the TOP PICK all use that same price. A row never reads "80% / price 80%", and a 1.34x row never sits in 1.5–3x.
import { describe, expect, it } from "vitest";
import { getStore } from "@/lib/data/store";
import { apply, edgeAtShownPrice } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { betQuote } from "@/lib/betFigures";
import { RANGES, rangePatch, rowFigures } from "@/lib/ice-home";
import type { Side, StoreMarket } from "@/lib/types";

const side = (o: Partial<Side> = {}): Side => ({ side_index: 0, outcome: "Yes", ask: 0.7, mid: 0.7, fee: 0.01, win_prob: 0.8, win_prob_low: 0.75, edge: 0.09, edge_low: 0.04, roi_pct: 12, model_level: "niche", model_neff: 200, model_events: 80, ...o });

describe("edge at the shown price", () => {
  it("a US card with no US edge is not a Best bet, whatever the international edge", () => {
    const s = side();
    const m = { best: s, us: { ask: 0.8, fee: 0.01, edge: -0.01, url: "https://polymarket.us/x" } } as unknown as StoreMarket;
    expect(edgeAtShownPrice(m, s, betQuote(m, s))).toBe(false);
    const ok = { best: s, us: { ask: 0.7, fee: 0.01, edge: 0.09, url: "https://polymarket.us/x" } } as unknown as StoreMarket;
    expect(edgeAtShownPrice(ok, s, betQuote(ok, s))).toBe(true);
  });
  it("our chance must beat the shown price plus the fee", () => {
    const s = side({ win_prob: 0.7 });
    const m = { best: s, us: null } as unknown as StoreMarket;
    expect(edgeAtShownPrice(m, s, betQuote(m, s))).toBe(false);   // 70% vs 70% + fee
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
