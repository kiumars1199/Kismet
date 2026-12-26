// @vitest-environment jsdom
// Dec 26: "You get if it wins" was filled in from the search's price, the last scan's, though the bet's price now had just been read.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const live = (ask: number) => {
  const s = { side_index: 0, outcome: "Lakers", ask, fee: 0.07 * ask * (1 - ask), win_prob: ask, roi_pct: null, edge: null };
  return { market: { id: "kalshi:KXNBAGAME-X", question: "Celtics at Lakers", category: "sports", niche: null, sides: [s, { ...s, side_index: 1, outcome: "No" }], best: s } };
};
let answer = live(0.5);
vi.mock("@/lib/api", () => ({ fetchMarket: async () => answer }));
import { AddBet } from "./AddBet";

HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const pick = async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ markets: [{ id: "kalshi:KXNBAGAME-X", question: "Lakers to beat Celtics", side_index: 0, outcome: "Kalshi", pays: 1.5 }] }))));
  render(<AddBet onClose={() => {}} stake={10} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "lakers" } });
  const hit = await screen.findByTestId("add-bet-hit");
  await act(async () => { fireEvent.click(hit); });
  return (screen.getByLabelText("What you get back if it wins, in dollars") as HTMLInputElement).value;
};

it("the payout is the price just read, after Kalshi's fee", async () => {
  expect(await pick()).toBe("19.32");   // 10 / (0.50 + 0.0175), not the search's 15
});
it("nobody selling right now: the search's figure stays", async () => {
  answer = live(1);
  expect(await pick()).toBe("15");
});
