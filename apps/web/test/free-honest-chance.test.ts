// Gate 2 re-run: Free's day sample showed a TOP PICK "90% / price 90%" (7090655, SF high temperature 60–61°F, international only:
// our chance 94.7%, Free's 5-point floor 90%, price 90%). Free keeps its 5-point steps (docs/15: no finer chance leaks), so a Best bet
// whose 5-point floor reads at or below its shown price is left out of Free's sample instead.
import { describe, expect, it } from "vitest";
import { getStore } from "@/lib/data/store";
import { freeView, gateMarket, readsAbovePrice, shownPrice } from "@/lib/data/gate";
import { freeSample } from "@/lib/data/respond";
import { bestBetsRows } from "@/lib/data/counts";

const pct = (p: number) => Math.round(p * 100);

describe("Free never shows a pick at or below its price", () => {
  it("7090655 keeps Free's 5-point floor (90%), reads at its price (90%), and is in no Free user's sample", async () => {
    const store = await getStore();
    const m = store.flags.find((x) => x.id === "7090655")!;
    expect(m.best.win_prob).toBeGreaterThan(0.94);
    const g = gateMarket(m, "free");
    expect(pct(g.best.win_prob)).toBe(90);   // 5-point steps, never 94%
    expect(pct(shownPrice(g, g.best)!)).toBe(90);
    expect(readsAbovePrice(g, g.best)).toBe(false);
    const free = freeView(store);
    expect(bestBetsRows(free).some((r) => r.market.id === "7090655")).toBe(true);   // still a Best bet (Pro sees it; the count is one)
    for (let u = 0; u < 500; u++) expect(freeSample(free, `u:user-${u}`).has("7090655"), `user-${u}`).toBe(false);
  });

  it("every Free sample row (many users) reads above its shown price, in 5-point steps", async () => {
    const free = freeView(await getStore());
    const rows = new Map(bestBetsRows(free).map((r) => [r.market.id, r]));
    for (let u = 0; u < 200; u++) {
      const sample = freeSample(free, `u:user-${u}`);
      expect(sample.size).toBeLessThanOrEqual(9);   // the top 3 of each of the three payout ranges
      expect(sample.size).toBeGreaterThan(0);
      for (const id of sample) {
        const r = rows.get(id)!;
        expect(pct(r.side.win_prob) % 5, id).toBe(0);
        const price = shownPrice(r.market, r.side);
        if (price != null) expect(pct(r.side.win_prob), `${id} for user-${u}`).toBeGreaterThan(pct(price));
      }
    }
  });
});
