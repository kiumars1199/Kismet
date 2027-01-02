// @vitest-environment jsdom
// Dec 26: a parlay kept in the browser paid what its bets paid on the day they were added. It is priced again when opened and while someone is there.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Leg } from "@/lib/combos";
import type { Market } from "@/lib/types";

const asked: string[] = [];
let answer: (id: string) => Promise<Market>;
let allowed = true;
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ({ canBeta: () => allowed, known: true }) }));
vi.mock("@/lib/api", () => ({ fetchRow: (id: string) => { asked.push(id); return answer(id); } }));
const { ComboTray } = await import("@/components/combo/ComboTray");
const { LEGS_LOOK_MS } = await import("@/components/combo/legNow");
const { useCombo } = await import("@/components/combo/useCombo");

const T = 1_798_000_000;
const market = (id: string, ask: number, at = T + 172_800) => {
  const side = (i: 0 | 1, a: number) => ({ side_index: i, outcome: i ? "No" : "Yes", ask: a, fee: 0.07 * a * (1 - a), win_prob: a < 1 ? a : 0, win_prob_low: a < 1 ? a : 0, ...(a < 1 ? { xvenue: { venue: "kalshi", ticker: id, ask: a, at } } : {}) });
  return { id, question: `Q ${id}`, event_id: `e-${id}`, event: "", url: "https://kalshi.com/markets/x", kalshi_ticker: id, sides: [side(0, ask), side(1, 0.5)], best: side(0, ask) } as unknown as Market;
};
const leg = (id: string) => ({ market_id: id, side_index: 0, question: `Team ${id} to win`, outcome: "Yes", event_id: `e-${id}`, event: "", url: "https://kalshi.com/markets/x", kalshi_ticker: id, ask: 0.5, fee: 0.0175, q: 0.5, q_low: 0.5, at: T, v: 2 }) as Leg;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const asks = () => useCombo.getState().legs.map((l) => l.ask);

beforeEach(() => {
  vi.useFakeTimers(); asked.length = 0; allowed = true;
  localStorage.setItem("me-combo-v1", JSON.stringify({ state: { legs: [leg("kalshi:A"), leg("kalshi:B")] }, version: 0 }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); useCombo.setState({ legs: [], open: false }); });

it("opened two days later: each bet at its price now, and the parlay's payout with it", async () => {
  answer = async (id) => market(id, 0.8);
  render(<ComboTray />);
  await pass(0);
  expect(asked).toEqual(["kalshi:A", "kalshi:B"]);
  expect(asks()).toEqual([0.8, 0.8]);
  expect(useCombo.getState().legs[0]).toMatchObject({ question: "Team kalshi:A to win", q_low: 0.8, at: T + 172_800 });
  expect(screen.getByTestId("combo-summary").textContent).toContain("Pays 1.52x");   // 1 / (0.8 + 0.0112)²
});

it("a price that moves while the page is open is followed", async () => {
  answer = async (id) => market(id, 0.8);
  render(<ComboTray />);
  await pass(0);
  answer = async (id) => market(id, 0.7, T + 172_900);
  await pass(LEGS_LOOK_MS);
  expect(asks()).toEqual([0.7, 0.7]);
});

it("no answer, nobody selling, or an older price: the bet keeps its numbers", async () => {
  answer = async (id) => { if (id === "kalshi:A") return market(id, 1); throw new Error("HTTP 404"); };
  render(<ComboTray />);
  await pass(0);
  answer = async (id) => market(id, 0.9, T - 60);
  await pass(LEGS_LOOK_MS);
  expect(asked).toHaveLength(4);
  expect(asks()).toEqual([0.5, 0.5]);
});

it("nothing is asked for with an empty parlay, or without the plan", async () => {
  allowed = false;
  answer = async (id) => market(id, 0.8);
  render(<ComboTray />);
  await pass(2 * LEGS_LOOK_MS);
  expect(asked).toEqual([]);
  cleanup();
  allowed = true;
  localStorage.setItem("me-combo-v1", JSON.stringify({ state: { legs: [] }, version: 0 }));
  render(<ComboTray />);
  await pass(2 * LEGS_LOOK_MS);
  expect(asked).toEqual([]);
});

it("a Kalshi bet is said once, in plain words (its own label sat under the title until Dec 29); a Polymarket bet keeps its side", async () => {
  answer = async () => { throw new Error("HTTP 404"); };
  localStorage.setItem("me-combo-v1", JSON.stringify({ state: { legs: [
    { ...leg("kalshi:S"), side_index: 1, question: "Colts at Texans: Spread", outcome: "Not Houston wins by over 7.5 points" },
    { ...leg("123"), question: "Lakers vs. Hornets", event: "Lakers vs. Hornets", outcome: "Lakers", kalshi_ticker: null },
  ] }, version: 0 }));
  await act(async () => { await useCombo.persist.rehydrate(); });
  render(<ComboTray />);
  await pass(0);
  act(() => useCombo.setState({ open: true }));
  const text = document.body.textContent!;
  expect(text).toContain("Houston not to win by 8 or more points");
  expect(text).not.toContain("Not Houston");
  expect(text).toContain("Bet Lakers · Pays");
});
