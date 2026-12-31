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
    expect(parlayX(5667.128)).toBe("5,667.13x");
    expect(parlayX(4)).toBe("4.00x");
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

// Audit, Dec 12: the same legs printed "Pays 3.2x" in the tray, "3.21x" on the Parlay page and on /check/combo, and a Polymarket leg
// "1.4x" in the tray where its card says "1.37x". One total format (parlayX) and each leg in its own card's format.
describe("one payout format for the same legs", () => {
  it("a leg reads as its own card", async () => {
    const { legPaysText } = await import("./parlay");
    const { multX } = await import("./card");
    const { kalshiPaysText, kalshiFee } = await import("./kalshiHome");
    expect(legPaysText({ market_id: "m1", kalshi_ticker: null, ask: 0.72, fee: 0.01 })).toBe(multX(1 / 0.73));   // "1.37x"
    expect(legPaysText({ market_id: "m1", kalshi_ticker: null, ask: 0.72, fee: 0.01 })).toBe("1.37x");
    for (const a of [0.045, 0.637, 0.66, 0.915]) {
      expect(legPaysText({ market_id: "kalshi:KX-1", kalshi_ticker: "KX-1", ask: a, fee: kalshiFee(a) })).toBe(kalshiPaysText(a));
    }
    expect(legPaysText({ market_id: "kalshi:KX-1", kalshi_ticker: "KX-1", ask: 0.045, fee: kalshiFee(0.045) })).toBe("20.83x");
  });
  it("the tray, the Parlay page and the parlay checker print the total with parlayX only", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const root = path.resolve(import.meta.dirname, "..");
    const tray = readFileSync(path.join(root, "components/combo/ComboTray.tsx"), "utf8");
    expect(tray).not.toMatch(/paysX|x2\(|\bpays\(l\./);
    expect(tray).toMatch(/Pays \{parlayX\(c\.pays\)\}/);
    const check = readFileSync(path.join(root, "components/check/ComboClient.tsx"), "utf8");
    expect(check).not.toMatch(/multX\(n\.multiplier\)|multX\(c\.drop/);
    expect(readFileSync(path.join(root, "app/combos/ParlayBuilder.tsx"), "utf8")).toMatch(/legPaysText/);
  });
});
