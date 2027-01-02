// M2a: Free keeps the sharp-book fair chance, rounded to a whole percent; paid sees it exact.
import { describe, expect, it } from "vitest";
import { gateMarket, rangeSide } from "@/lib/data/gate";
import type { Side, StoreMarket } from "@/lib/types";

const side = (o: Partial<Side> = {}): Side => ({ side_index: 0, outcome: "Yes", ask: 0.71, mid: 0.7, fee: 0.01, win_prob: 0.81, win_prob_low: 0.7, edge: 0.09, edge_low: 0.05, roi_pct: 12, model_level: "niche", model_neff: 120, model_events: 40, ...o });
const fair = { prob: 0.7234, source: "sharp" as const, books: 3, at: 1700000000 };

describe("Free gating of side.fair", () => {
  it("keeps it as a whole percent", () => {
    const g = rangeSide(side({ fair }));
    expect(g.fair).toEqual({ ...fair, prob: 0.72 });
  });
  it("adds nothing when the side has none", () => {
    expect("fair" in rangeSide(side())).toBe(false);
  });
  it("gateMarket bands every side and best; paid tiers get it exact", () => {
    const s0 = side({ fair }), s1 = side({ side_index: 1, outcome: "No", fair: { ...fair, prob: 0.2766 } });
    const m = { sides: [s0, s1], best: s0 } as unknown as StoreMarket;
    const f = gateMarket(m, "free");
    expect(f.sides.map((s) => s.fair?.prob)).toEqual([0.72, 0.28]);
    expect(f.best.fair?.prob).toBe(0.72);
    expect(gateMarket(m, "pro").sides[0]!.fair?.prob).toBe(0.7234);
  });
});
