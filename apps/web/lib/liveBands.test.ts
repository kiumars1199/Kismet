import { describe, expect, it } from "vitest";
import { liveBands, parseLedger, type LedgerRow } from "./liveBands";

const row = (o: Partial<LedgerRow>): LedgerRow => ({ id: "m1", side_index: 0, flagged_at: 100, edge: 0.03, win_prob: 0.8, ask: 0.75, result: "won", pnl: 0.24, ...o });

describe("liveBands (T-hon1)", () => {
  it("counts each market and side once, at its first flag, and splits by the rating shown then", () => {
    const b = liveBands([
      row({ flagged_at: 200, edge: 0.2, result: "lost", pnl: -0.76 }),   // a later re-flag of m1: dropped
      row({}),                                                          // m1 first flag: 2–5 pts, won
      row({ id: "m2", edge: 0.07, win_prob: 0.9, result: "lost", pnl: -0.8 }),
      row({ id: "m3", edge: 0.16, win_prob: 0.7, result: null, pnl: null }),   // not settled
    ]);
    expect(b.all).toMatchObject({ bets: 2, won: 0.5 });
    expect(b.all!.predicted).toBeCloseTo(0.85);
    expect(b.all!.perBet).toBeCloseTo(-0.28);
    expect(b.bands.map((x) => [x.key, x.bets])).toEqual([["2-5", 1], ["5-10", 1]]);
  });

  it("no settled bets: no record, no bands", () => {
    expect(liveBands([row({ result: null, pnl: null })])).toEqual({ all: null, bands: [] });
    expect(liveBands(parseLedger(undefined))).toEqual({ all: null, bands: [] });
  });

  it("skips broken lines", () => {
    expect(parseLedger(`${JSON.stringify(row({}))}\n{"id": "torn`)).toHaveLength(1);
  });
});

describe("Gate 2: the bands add up to the total", () => {
  it("a graded pick with no rating, or one under 2 pts, is counted in Other, never dropped", () => {
    const row = (id: string, edge: number | null, result: "won" | "lost") => ({ id, side_index: 0, flagged_at: 1, edge, win_prob: 0.7, ask: 0.6, result, pnl: result === "won" ? 0.4 : -0.6 });
    const b = liveBands([row("a", 0.03, "won"), row("b", 0.2, "lost"), row("c", null, "lost"), row("d", 0.01, "won")]);
    expect(b.bands.map((x) => x.key)).toEqual(["2-5", "15+", "other"]);
    expect(b.bands.reduce((n, x) => n + x.bets, 0)).toBe(b.all!.bets);
    expect(b.bands.find((x) => x.key === "other")!.bets).toBe(2);
  });
});
