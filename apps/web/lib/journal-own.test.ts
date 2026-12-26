// "Add a bet" on My bets: a bet found by search or typed in, from two amounts (what you bet, what you get back).
import { describe, expect, it } from "vitest";
import { hasPage, idsToSettle, needsSettling, OWN_BET_PREFIX, pnl, priceFrom, stake } from "@/lib/journal";
import { kalshiFee } from "@/lib/kalshiId";
import type { JournalEntry } from "@/lib/repo/types";

const row = (o: Partial<JournalEntry>) => ({
  id: "1", market_id: `${OWN_BET_PREFIX}a`, side_index: 0, outcome: null, question: "Lakers and Celtics", category: null, niche: null, price: 0.2, shares: 50, fee: 0,
  placed_at: "2026-12-24T00:00:00Z", model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null, ...o,
}) as JournalEntry;

describe("a typed bet", () => {
  it("$10 to get $50 back: stake 10, wins 40, loses 10", () => {
    const b = { price: priceFrom(10 / 50, () => 0), shares: 50, fee: 0 };
    expect(stake(b)).toBeCloseTo(10, 6);
    expect(pnl(b, "won")).toBeCloseTo(40, 6);
    expect(pnl(b, "lost")).toBeCloseTo(-10, 6);
  });
  it("is never asked about or opened: no market behind it", () => {
    expect(needsSettling(row({}))).toBe(false);
    expect(needsSettling(row({ result: "won" }))).toBe(false);
    expect(idsToSettle([row({}), row({ id: "2", market_id: "123" })])).toEqual(["123"]);
    expect([hasPage("own-a"), hasPage("combo-a"), hasPage("kalshi-KXMVE-1"), hasPage("kalshi:KXNBA-1"), hasPage("123")]).toEqual([false, false, false, true, true]);
  });
});

describe("priceFrom", () => {
  it.each([0.05, 0.3, 0.68, 0.97])("price %s comes back out of price + Kalshi's fee", (p) => {
    const got = priceFrom(p + kalshiFee(p), kalshiFee);
    expect(got + kalshiFee(got)).toBeCloseTo(p + kalshiFee(p), 6);
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThan(1);
  });
});
