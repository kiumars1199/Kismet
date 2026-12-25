// T-46: journal settlement cron over a mocked Supabase (settlement source injected, no network).
import { describe, expect, it, vi } from "vitest";
import { settleJournal } from "@/lib/settle";
import { fakeSupabase } from "./fakeSupabase";

describe("settlement cron (T-46)", () => {
  const bet = (o: Record<string, unknown> = {}) => ({
    id: "j1", user_id: "u1", market_id: "m1", side_index: 0, price: 0.6, shares: 10, fee: 0.01, closing_price: null,
    result: null, settled_at: null, pnl_usd: null, placed_at: "2026-11-01T00:00:00Z", ...o,
  });

  it("settles every user's open rows with result, P&L and closing price, then is a no-op", async () => {
    const d = fakeSupabase({ journal: [bet(), bet({ id: "j2", user_id: "u2", side_index: 1 }), bet({ id: "j3", market_id: "m2" })] });
    const settle = vi.fn(async (id: string) => id === "m1"
      ? { resolved: true, winner_side_index: 0 as const, closing_prices: [0.7, 0.3] as [number, number] }
      : { resolved: false, winner_side_index: null, closing_prices: [null, null] as [null, null] });
    const now = new Date("2026-11-17T07:30:00Z");
    expect(await settleJournal(d as never, now, settle)).toEqual({ rows: 3, markets: 2, updated: 2, failed: 0, left: 0 });
    const [j1, j2, j3] = d.tables.journal!;
    expect(j1).toMatchObject({ result: "won", closing_price: 0.7, settled_at: now.toISOString() });
    expect(j1!.pnl_usd).toBeCloseTo(10 * (1 - 0.61), 6);
    expect(j2).toMatchObject({ result: "lost", closing_price: 0.3 });
    expect(j2!.pnl_usd).toBeCloseTo(-10 * 0.61, 6);
    expect(j3).toMatchObject({ result: null, closing_price: null });

    const again = await settleJournal(d as never, now, settle);
    expect(again.updated).toBe(0);
    expect(again.rows).toBe(1);   // only the still-open m2 row is looked at
  });

  it("past 1,000 open bets, every one is looked at: the oldest, and the newest behind 1,000 that never get an answer (Dec 25)", async () => {
    const many = Array.from({ length: 1001 }, (_, i) => bet({ id: `n${i}`, market_id: "new", placed_at: "2026-12-20T00:00:00Z" }));
    const d = fakeSupabase({ journal: [...many, bet({ id: "old", market_id: "old" }), bet({ id: "latest", market_id: "latest", placed_at: "2026-12-24T00:00:00Z" })] });
    const settle = vi.fn(async (id: string) => (id === "new" ? { resolved: false, winner_side_index: null, closing_prices: [null, null] as [null, null] }
      : { resolved: true, winner_side_index: 0 as const, closing_prices: [0.7, 0.3] as [number, number] }));
    expect(await settleJournal(d as never, new Date(), settle)).toMatchObject({ rows: 1003, markets: 3, updated: 2 });
    for (const id of ["old", "latest"]) expect(d.tables.journal!.find((r) => r.id === id)).toMatchObject({ result: "won" });
  });

  it("a bet typed in by hand has no market: it is never asked about", async () => {
    const d = fakeSupabase({ journal: [bet({ id: "own", market_id: "own-1" }), bet()] });
    const settle = vi.fn(async (_id: string) => ({ resolved: true, winner_side_index: 0 as const, closing_prices: [0.7, 0.3] as [number, number] }));
    expect(await settleJournal(d as never, new Date(), settle)).toMatchObject({ rows: 1, updated: 1 });
    expect(settle.mock.calls.map((c) => c[0])).toEqual(["m1"]);
  });

  it("nor is a parlay that was never one market; one kept at Kalshi's price is", async () => {
    const d = fakeSupabase({ journal: [bet({ id: "c", market_id: "combo-1-2" }), bet({ id: "k", market_id: "kalshi-KXMVE-S1-AB" })] });
    const settle = vi.fn(async (_id: string) => ({ resolved: true, winner_side_index: 0 as const, closing_prices: [null, null] as [null, null] }));
    expect(await settleJournal(d as never, new Date(), settle)).toMatchObject({ rows: 1, updated: 1 });
    expect(settle.mock.calls.map((c) => c[0])).toEqual(["kalshi-KXMVE-S1-AB"]);
    expect((await settleJournal(d as never, new Date(), settle)).rows).toBe(0);   // graded: done
  });

  it("out of time: bets with no result went first, what was done is kept, and the next day starts elsewhere", async () => {
    const rows = [bet({ id: "p", market_id: "priced", result: "won", placed_at: "2026-10-01T00:00:00Z" }), ...Array.from({ length: 1200 }, (_, i) => bet({ id: `n${i}`, market_id: `n${i}` }))];
    const run = async (day: string) => {
      const d = fakeSupabase({ journal: rows.map((r) => ({ ...r })) });
      let t = 0;
      const settle = vi.fn(async (_id: string) => { t += 1_000; return { resolved: true, winner_side_index: 0 as const, closing_prices: [0.7, 0.3] as [number, number] }; });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const out = await settleJournal(d as never, new Date(day), settle, () => t);
      warn.mockRestore();
      return { out, asked: settle.mock.calls.map((c) => c[0]) };
    };
    const a = await run("2026-12-25T07:30:00Z"), b = await run("2026-12-26T07:30:00Z");
    expect(a.out).toMatchObject({ rows: 1201, updated: 40, left: 1161 });
    expect(a.asked).not.toContain("priced");
    expect(a.asked.filter((id) => b.asked.includes(id))).toEqual([]);
  });
});
