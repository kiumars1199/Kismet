// @vitest-environment jsdom
// Dec 25: a lost answer left "Checking your results…", the invite link and the bet size waiting for as long as the page was open.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JournalEntry } from "@/lib/repo/types";
import type { Market } from "@/lib/types";

const row: JournalEntry = {
  id: "a", market_id: "m", side_index: 0, outcome: "Yes", question: "Q?", category: "sports", niche: "nfl", price: 0.5, shares: 20, fee: 0,
  placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
};
const rows = [row], profile = { numbers_mode: "simple", odds_format: "percent", bankroll_usd: 1000, kelly_fraction: 0.25, default_stake_usd: 10 };
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => rows, useProfile: () => profile }));
const { JournalView } = await import("@/components/journal/JournalView");
const { InvitePanel } = await import("@/components/share/InvitePanel");
const { DrawerExtras } = await import("@/components/market/DrawerExtras");

const lost = (i?: RequestInit) => new Promise<Response>((_ok, no) => i?.signal?.addEventListener("abort", () => no(i.signal!.reason)));
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("My bets: says it couldn't check the results", async () => {
  vi.stubGlobal("fetch", vi.fn((_u: string, i?: RequestInit) => lost(i)));
  render(<JournalView />);
  await pass(1000);
  expect(screen.getByText("Checking your results…")).toBeTruthy();
  await pass(30_000);
  expect(screen.getByText(/Couldn't check results just now/)).toBeTruthy();
});
it("the invite link: offers Try again", async () => {
  vi.stubGlobal("fetch", vi.fn((_u: string, i?: RequestInit) => lost(i)));
  render(<InvitePanel />);
  await pass(26_000);
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});
const side = { side_index: 0, outcome: "Yes", ask: 0.5, fee: 0, win_prob: 0.8, win_prob_low: 0.7, roi_pct: 1 };
const market = { id: "m", question: "Q?", category: "sports", niche: "nfl", tokens: ["t", "u"], sides: [side, side], best: side } as unknown as Market;
it("bet size: the live price never answers, so it uses the last one seen and says so", async () => {
  vi.stubGlobal("fetch", vi.fn((_u: string, i?: RequestInit) => lost(i)));
  render(<DrawerExtras market={market} side={0} />);
  expect(screen.getByText("Checking the live price…")).toBeTruthy();
  await pass(26_000);
  expect(screen.getByText(/The live price didn't answer, so this uses the last one we saw/)).toBeTruthy();
});
it("bet size: the check for that amount fails, and it stops saying Checking", async () => {
  vi.stubGlobal("fetch", vi.fn(async (u: string) => (u.includes("stake=") ? Response.json({}, { status: 503 }) : Response.json({ book_ok: true, best_ask: 0.5, fee_at_ask: 0, net_edge: 0.2, capacity_usd: 1e6, stakes: [] }))));
  render(<DrawerExtras market={market} side={0} />);
  await pass(1000);
  expect(screen.getByText(/We couldn't check the price for that size/)).toBeTruthy();
  expect(screen.queryByText(/Checking/)).toBeNull();
});
