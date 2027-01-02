// @vitest-environment jsdom
// Dec 26: on the Parlay page the picked bets followed their price and the list under them did not, so one bet showed two payouts.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ParlayBet } from "@/lib/data/parlayBets";
import type { Market } from "@/lib/types";

const asked: string[] = [];
let answer: (id: string) => Promise<Market>;
vi.mock("next/navigation", () => ({ usePathname: () => "/combos", useRouter: () => ({ refresh() {} }) }));
vi.mock("@/lib/api", () => ({ fetchRow: (id: string) => { asked.push(id); return answer(id); } }));
vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
vi.stubGlobal("CSS", { supports: () => true });
const { ParlayBuilder } = await import("@/app/combos/ParlayBuilder");
const { LEGS_LOOK_MS } = await import("@/components/combo/legNow");
const { useCombo } = await import("@/components/combo/useCombo");

const T = 1_798_000_000;
const market = (id: string, ask: number, at: number) => {
  const side = (i: 0 | 1, a: number) => ({ side_index: i, outcome: i ? "No" : "Yes", ask: a, fee: 0.07 * a * (1 - a), win_prob: a < 1 ? a : 0, win_prob_low: a < 1 ? a : 0, ...(a < 1 ? { xvenue: { venue: "kalshi", ticker: id, ask: a, at } } : {}) });
  return { id, question: `Q ${id}`, event_id: `e-${id}`, event: "", url: "https://kalshi.com/markets/x", kalshi_ticker: id, sides: [side(0, ask), side(1, 0.5)], best: side(0, ask) } as unknown as Market;
};
const bet = (id: string, ask = 0.5, at = T) => ({
  leg: { market_id: id, side_index: 0, question: `Team ${id} to win`, outcome: "Yes", event_id: `e-${id}`, event: "", url: "https://kalshi.com/markets/x", kalshi_ticker: id, ask, fee: 0.07 * ask * (1 - ask), q: ask, q_low: ask, at, v: 2 },
  title: `Team ${id} to win`, game: id, sport: "NBA", closes_at: T + 1e8, kalshi: true,
}) as unknown as ParlayBet;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const cards = () => screen.getAllByTestId("parlay-bet").map((e) => /pays ([\d.]+x)/.exec(e.textContent ?? "")?.[1]);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T * 1000); asked.length = 0; });
afterEach(() => { cleanup(); vi.useRealTimers(); useCombo.setState({ legs: [], open: false }); });

it("the list's payouts follow the price while the page is open; no card moves", async () => {
  answer = async (id) => market(id, id === "kalshi:A" ? 0.6 : 1, T + 60);   // B: nobody sells it right now
  render(<ParlayBuilder bets={[bet("kalshi:A"), bet("kalshi:B")]} />);
  expect(cards()).toEqual(["1.93x", "1.93x"]);
  expect(asked).toEqual([]);   // nothing extra on opening
  await pass(LEGS_LOOK_MS);
  expect(asked).toEqual(["kalshi:A", "kalshi:B"]);
  expect(cards()).toEqual(["1.62x", "1.93x"]);
});

it("a page asked for again with a newer price shows that one", async () => {
  answer = async (id) => market(id, 0.6, T + 60);
  const { rerender } = render(<ParlayBuilder bets={[bet("kalshi:A")]} />);
  await pass(LEGS_LOOK_MS);
  expect(cards()).toEqual(["1.62x"]);
  rerender(<ParlayBuilder bets={[bet("kalshi:A", 0.8, T + 900)]} />);
  expect(cards()).toEqual(["1.23x"]);
});

it("added after the price moved: the bet joins the parlay at the price its card shows", async () => {
  answer = async (id) => market(id, 0.6, T + 60);
  render(<ParlayBuilder bets={[bet("kalshi:A")]} />);
  await pass(LEGS_LOOK_MS);
  await act(async () => { screen.getByTestId("parlay-add").click(); });
  expect(useCombo.getState().legs.map((l) => l.ask)).toEqual([0.6]);
});
