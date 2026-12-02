// Gate 2 re-run: Free's day sample showed a TOP PICK "90% / price 90%" (7090655, SF high temperature 60–61°F, international only:
// our chance 94.7% floored to Free's 5-point band). Free's rounding never makes a pick's chance read at or below the price its card
// shows, and Free's sample only holds Best bets whose chance reads above that price.
import { describe, expect, it } from "vitest";
import { getStore } from "@/lib/data/store";
import { freeView, gateMarket, readsAbovePrice, shownPrice } from "@/lib/data/gate";
import { freeSample } from "@/lib/data/respond";
import { bestBetsRows } from "@/lib/data/counts";
import { chancePct } from "@/lib/chance";
import type { StoreMarket } from "@/lib/types";

const pct = (p: number) => Math.round(p * 100);

describe("Free never shows a pick at or below its price", () => {
  it("7090655: Free reads 94%, not 90%, beside price 90%", async () => {
    const store = await getStore();
    const m = store.flags.find((x) => x.id === "7090655")!;
    expect(m.best.win_prob).toBeGreaterThan(0.94);
    expect(m.best.ask).toBe(0.9);
    const g = gateMarket(m, "free");
    expect(chancePct(g.best.win_prob)).toBe("94%");
    expect(g.best.win_prob).toBeLessThanOrEqual(m.best.win_prob);   // still never above our estimate
    expect(gateMarket(g, "free").best.win_prob).toBe(g.best.win_prob);   // gating twice (store view, then the page) keeps it
    expect(readsAbovePrice(g, g.best)).toBe(true);
  });

  it("a chance that would still read at the price after whole-percent rounding stays out of Free's sample", () => {
    const m = { id: "x", us: { ask: 0.9, fee: 0.004, edge: 0.001, roi_pct: 0.1, url: "u" }, best: { side_index: 0, ask: 0.86, win_prob: 0.905 } } as unknown as StoreMarket;
    const s = { ...m.best, ask: 0.86, fee: 0.01, mid: 0.86, win_prob_low: 0.88, edge: 0.03, edge_low: 0.01, roi_pct: 3, model_level: "niche", model_neff: 100, model_events: 50, outcome: "Yes" } as StoreMarket["best"];
    const mm = { ...m, best: s, sides: [s] } as StoreMarket;
    expect(shownPrice(mm, s)).toBe(0.9);   // the US quote on a US card
    const g = gateMarket(mm, "free");
    expect(pct(g.best.win_prob)).toBe(90);   // 90.5% floors to 90 either way: no finer number is shown
    expect(readsAbovePrice(g, g.best)).toBe(false);   // so freeSample leaves it out
  });

  it("every Free sample row (many users) reads above its shown price; no row is ever 'N% / price N%'", async () => {
    const free = freeView(await getStore());
    const rows = new Map(bestBetsRows(free).map((r) => [r.market.id, r]));
    for (let u = 0; u < 200; u++) {
      for (const id of freeSample(free, `u:user-${u}`)) {
        const r = rows.get(id)!;
        const price = shownPrice(r.market, r.side);
        if (price != null) expect(pct(r.side.win_prob), `${id} for user-${u}`).toBeGreaterThan(pct(price));
      }
    }
  });
});
