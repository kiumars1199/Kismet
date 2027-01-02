// The Parlay page's titles come from the full market: a soccer total says goals, never points (a saved leg alone has no sport).
import { describe, expect, it } from "vitest";
import { buildStore, loadRaw } from "@/lib/data/store";
import { parlayBets } from "@/lib/data/parlayBets";

describe("parlayBets titles", () => {
  it("every listed bet has a plain title, and soccer never counts points", async () => {
    const store = buildStore(await loadRaw());
    const bets = parlayBets(store, 500);
    expect(bets.length).toBeGreaterThan(0);
    for (const b of bets) {
      expect(b.title.trim().length).toBeGreaterThan(0);
      const m = store.byId.get(b.leg.market_id);
      if (m && /soccer/.test(m.niche) && !b.kalshi) expect(b.title).not.toMatch(/\bpoints?\b/);
    }
  });
});
