// @vitest-environment jsdom
// Dec 26: a list left open kept "Today" and "Bet on Kalshi" on a game already being played; its own page already said "Started" and had no button.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {}, prefetch() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/watch/WatchStar", () => ({ WatchStar: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => <button>I placed this</button>, kalshiLogTarget: () => null }));
vi.mock("@/components/shell/LinkPending", () => ({ LinkPending: () => null, usePush: () => ({ push() {}, opening: null }) }));
const { IceRow } = await import("@/components/screener/IceHome");

const row = (startsIn: number, game = true): ApiRow => {
  const at = Math.floor(Date.now() / 1000) + startsIn;
  const side = { outcome: "Juventus", side_index: 0, ask: 0.66, xvenue: { fee: 0.0157, at: 1 } };
  return { market: { id: "kalshi:KXSERIEAGAME-X", venue: "kalshi", question: "Juventus vs Udinese", category: game ? "sports" : "weather", niche: "soccer", tags: ["soccer"], url: "https://kalshi.com/markets/kxserieagame/x", closes_at: at, ...(game ? { starts_at: at } : {}), sides: [side], best: side }, side } as unknown as ApiRow;
};
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });
const card = () => screen.getByTestId("bet-card").textContent;

it("a game that starts while the list is open: the card says so and has no bet button", async () => {
  render(<IceRow r={row(300)} />);
  await pass(240_000);
  expect(screen.getByTestId("venue-button")).toBeTruthy();
  await pass(80_000);
  expect(screen.queryByTestId("venue-button")).toBeNull();
  expect(card()).toContain("· Started");
  expect(card()).toContain("I placed this");   // a bet made before the start can still be written down
});
it("anything but a game says Closed", async () => {
  render(<IceRow r={row(60, false)} />);
  await pass(80_000);
  expect(card()).toContain("· Closed");
});
it("a phone whose clock is ahead hides nothing on a list just opened", async () => {
  render(<IceRow r={row(-600)} />);
  await pass(80_000);
  expect(screen.getByTestId("venue-button")).toBeTruthy();
});
