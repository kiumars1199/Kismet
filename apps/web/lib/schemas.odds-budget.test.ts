import { describe, expect, it } from "vitest";
import { ScanMeta } from "@/lib/schemas";

const base = {
  instance: "kismet", platform: "polymarket", scanned_at: 1_796_000_000, model_half_life_days: null,
  markets_scanned: 10, flags: 1, rule: { min_edge: 0.02, confidence_z: 1, price_range: [0.1, 0.9] },
};

describe("ScanMeta.odds_budget (M6, read by ops/monitor.py through /api/meta)", () => {
  it("keeps the OddsPapi count and the key-configured flag", () => {
    const m = ScanMeta.parse({ ...base, odds_budget: { month: "2026-12", used: 12, limit: 230, key: true } });
    expect(m.odds_budget).toEqual({ month: "2026-12", used: 12, limit: 230, key: true });
  });
  it("allows an unreadable count (null) and an older scan without the field", () => {
    expect(ScanMeta.parse({ ...base, odds_budget: { month: "2026-12", used: null, limit: 230, key: true } }).odds_budget?.used).toBeNull();
    expect(ScanMeta.parse(base).odds_budget).toBeUndefined();
  });
  it("accepts the engine's fallback when the budget could not be read", () => {
    expect(ScanMeta.safeParse({ ...base, odds_budget: { month: null, used: null, limit: 230, key: false } }).success).toBe(true);
  });
  it("rejects a malformed budget", () => {
    expect(ScanMeta.safeParse({ ...base, odds_budget: { month: "2026-12", used: "x", limit: 230, key: true } }).success).toBe(false);
  });
});
