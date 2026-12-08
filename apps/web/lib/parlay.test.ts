import { describe, expect, it } from "vitest";
import { combo } from "./combos";
import { parlayStakePays, parlayTotals, parlayX, sameGameReason } from "./parlay";

const A = { ask: 0.6, fee: 0.01, q: 0.7, q_low: 0.65, event_id: "e1", event: "Event 1" };
const B = { ask: 0.5, fee: 0.01, q: 0.58, q_low: 0.54, event_id: "e2", event: "Event 2" };

describe("parlay totals", () => {
  it("none with fewer than 2 legs", () => {
    expect(parlayTotals([])).toBeNull();
    expect(parlayTotals([A])).toBeNull();
  });
  it("is the tray's combo math: cautious chance, payout 1 / price", () => {
    const t = parlayTotals([A, B])!;
    const c = combo([A, B]);
    expect(t.chance).toBe("35%");              // 0.65 x 0.54
    expect(t.pays).toBe(parlayX(c.pays));
    expect(t.pays).toBe("3.21x");              // 1 / (0.61 x 0.51)
    expect(t.stake).toBe("$32.14");
    expect(t.sameEvent).toEqual([]);
  });
  it("formats payouts as multipliers", () => {
    expect(parlayX(1.4749)).toBe("1.47x");
    expect(parlayStakePays(1.47)).toBe("$14.70");
    expect(parlayStakePays(120.5)).toBe("$1,205.00");
  });
});

describe("one bet per game", () => {
  const picked = [{ market_id: "m1", event_id: "e1", game: "g1" }];
  it("blocks the same event or the same game", () => {
    expect(sameGameReason({ market_id: "m2", event_id: "e1" }, picked)).toMatch(/one bet per game/i);
    expect(sameGameReason({ market_id: "m2", event_id: "e9", game: "g1" }, picked)).toMatch(/one bet per game/i);
  });
  it("allows another game, and the bet itself", () => {
    expect(sameGameReason({ market_id: "m2", event_id: "e2", game: "g2" }, picked)).toBeNull();
    expect(sameGameReason({ market_id: "m1", event_id: "e1", game: "g1" }, picked)).toBeNull();
  });
});
