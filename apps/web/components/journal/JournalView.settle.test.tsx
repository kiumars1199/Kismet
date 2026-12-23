// @vitest-environment jsdom
// Dec 23: My bets checks results when it opens. A result marked (or a bet deleted) while that ran was overwritten by the answer.
import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { JournalEntry } from "@/lib/repo/types";

const bet = (id: string): JournalEntry => ({
  id, market_id: `m-${id}`, side_index: 0, outcome: "Yes", question: "Q?", category: "sports", niche: "nfl", price: 0.6, shares: 10, fee: 0,
  placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
});
const rows = [bet("open"), bet("marked"), bet("deleted")];
const now: Record<string, JournalEntry> = { open: rows[0]!, marked: { ...rows[1]!, result: "void", pnl_usd: 0 } };   // what the user did meanwhile
const update = vi.fn(async (_id: string, _p: Partial<JournalEntry>) => null);
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => rows, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
vi.mock("@/lib/repo", async (orig) => ({ ...(await orig<object>()), getRepo: () => ({ journal: { get: async (id: string) => now[id] ?? null, update } }) }));
vi.stubGlobal("fetch", vi.fn(async () => Response.json(Object.fromEntries(rows.map((r) => [r.market_id, { resolved: true, winner_side_index: 1, closing_prices: [null, null] }])))));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
const { JournalView } = await import("./JournalView");

it("fills in only bets still open: a marked result stays, a deleted bet is left alone", async () => {
  await act(async () => { render(<JournalView />); await new Promise((r) => setTimeout(r, 20)); });
  expect(update.mock.calls.map(([id, p]) => [id, p.result])).toEqual([["open", "lost"]]);
});

it("many results are saved together, not each waiting for the last", async () => {
  update.mockClear();
  update.mockImplementation(() => new Promise(() => {}));   // the server hasn't answered any yet
  now.deleted = rows[2]!; now.marked = rows[1]!;
  await act(async () => { render(<JournalView />); await new Promise((r) => setTimeout(r, 20)); });
  expect(update).toHaveBeenCalledTimes(3);
});
