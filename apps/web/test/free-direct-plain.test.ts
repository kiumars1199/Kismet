// M7: Free opening /m/<id> directly. A Best bet whose 5-point floor reads at or below its price ("90% / price 90%") is not a pick
// for Free (the rule that keeps it out of Free's list), so the page body carries no tier/edge and the plain chance view renders.
import { describe, expect, it } from "vitest";
import { hasEdge } from "@/lib/data/edge";
import { gateMarket } from "@/lib/data/gate";
import { marketBody, plainForFree } from "@/lib/data/respond";
import { buildStore, loadRaw } from "@/lib/data/store";
import type { StoreMarket } from "@/lib/types";

const store = buildStore(await loadRaw());
const pick = store.flags.find((f) => hasEdge(f) && !f.us)!;
const withBest = (m: StoreMarket, ask: number, win_prob: number): StoreMarket => {
  const best = { ...m.best, ask, win_prob };
  return { ...m, best, sides: m.sides.map((s) => (s.side_index === best.side_index ? best : s)) };
};

describe("plainForFree", () => {
  it("fixture has a pick to start from", () => expect(pick).toBeTruthy());
  it("drops the tier and edge when Free's banded chance does not read above the price", () => {
    const g = gateMarket(withBest(pick, 0.7, 0.72), "free");   // 72% floors to 70%: "70% / price 70%"
    expect(hasEdge(g)).toBe(true);
    const out = plainForFree(g, "free");
    expect(hasEdge(out)).toBe(false);
    expect(out.has_edge).toBe(false);
  });
  it("leaves a pick that reads above its price, and exact tiers, alone", () => {
    const g = gateMarket(withBest(pick, 0.5, 0.62), "free");
    expect(plainForFree(g, "free")).toBe(g);
    const s = withBest(pick, 0.7, 0.72);
    expect(plainForFree(s, "pro")).toBe(s);
  });
  it("marketBody for Free is a pick for exactly the bets that read above their price", () => {
    for (const f of store.flags.filter((x) => hasEdge(x)).slice(0, 40)) {
      const b = marketBody(store, f, "free").market;
      const g = gateMarket(f, "free");
      const price = (g.us != null ? g.us.ask : g.best.ask) ?? 0;
      expect(hasEdge(b)).toBe(Math.round(g.best.win_prob * 100) > Math.round(price * 100));
    }
  });
});
