// @vitest-environment jsdom
// Dec 31: Kalshi bets never get a closing price, so someone who only bets there read "Beat the closing price: —" in My bets for good.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const bet = (id: string, market_id: string) => ({ id, market_id, side_index: 0, outcome: "San Francisco", question: "Pro Football Champion", category: "sports", niche: "nfl",
  price: 0.5, shares: 10, fee: 0.0175, placed_at: "2026-12-29T22:30:00.000Z", model_win_prob: null, model_edge: null, closing_price: null, result: "won", settled_at: "2026-12-31T02:10:00.000Z", pnl_usd: 4.825, tags: [], note: null });
const kept = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => kept.rows, useProfile: () => ({ numbers_mode: "simple", odds_format: "cents" }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
const { JournalView } = await import("@/components/journal/JournalView");
afterEach(cleanup);
const LABEL = "Beat the closing price";

it("left out when every bet is Kalshi's or typed in by hand", () => {
  kept.rows = [bet("1", "kalshi:KXSB-27-SF"), bet("2", "kalshi-KXMVE-1"), bet("3", "own-1")];
  render(<JournalView />);
  expect(screen.getByText("Win rate")).toBeTruthy();
  expect(screen.queryByText(LABEL)).toBeNull();
});
it("there with one Polymarket bet, whose closing price will come", () => {
  kept.rows = [bet("1", "kalshi:KXSB-27-SF"), bet("2", "512345")];
  render(<JournalView />);
  expect(screen.getByText(LABEL)).toBeTruthy();
});
