// @vitest-environment jsdom
// Dec 31: a bet whose stake came back said "Void", a word a first-time bettor may not know. The badge and the menu to mark a result say "Refunded".
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const bet = { id: "j1", market_id: "kalshi:KXHIGHNY-26DEC30-T40", side_index: 0, outcome: "41° or above", question: "Highest temperature in NYC on Dec 30, 2026?", category: "weather", niche: null,
  price: 0.5, shares: 10, fee: 0.0175, placed_at: "2026-12-29T22:30:00.000Z", model_win_prob: null, model_edge: null, closing_price: null, result: "void", settled_at: "2026-12-31T02:10:00.000Z", pnl_usd: 0, tags: [], note: null };
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => [bet], useProfile: () => ({ numbers_mode: "simple", odds_format: "cents" }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
const { JournalView } = await import("@/components/journal/JournalView");

it("a refunded bet says so", () => {
  render(<JournalView />);
  expect(screen.getAllByTestId("bet-status").map((b) => b.textContent)).toEqual(["Refunded"]);
  expect(document.body.textContent).not.toMatch(/\bvoid\b/i);
});
