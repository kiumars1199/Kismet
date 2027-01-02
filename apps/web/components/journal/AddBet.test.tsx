// @vitest-environment jsdom
// Dec 26: "You get if it wins" was filled in from the search's price, the last scan's, though the bet's price now had just been read.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const live = (ask: number) => {
  const s = { side_index: 0, outcome: "Lakers", ask, fee: 0.07 * ask * (1 - ask), win_prob: ask, roi_pct: null, edge: null };
  return { market: { id: "kalshi:KXNBAGAME-X", question: "Celtics at Lakers", category: "sports", niche: null, sides: [s, { ...s, side_index: 1, outcome: "No" }], best: s } };
};
let answer = live(0.5);
let wait: Promise<unknown> = Promise.resolve();
vi.mock("@/lib/api", () => ({ fetchMarket: async () => { await wait; return answer; } }));
const insert = vi.fn(async () => ({ id: "x" }));
vi.mock("@/lib/repo", async (real) => ({ ...(await real<object>()), getRepo: () => ({ journal: { insert } }) }));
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

it("the form opens on the tap, before the bet's own page has answered; the live payout follows, and a typed one stays", async () => {
  answer = live(0.5);
  let go = () => {};
  wait = new Promise<void>((ok) => { go = ok; });
  expect(await pick()).toBe("15");   // the search's figure at once
  await act(async () => { go(); await wait; });
  const back = screen.getByLabelText("What you get back if it wins, in dollars") as HTMLInputElement;
  expect(back.value).toBe("19.32");
  cleanup();
  wait = new Promise<void>((ok) => { go = ok; });
  await pick();
  const typed = screen.getByLabelText("What you get back if it wins, in dollars") as HTMLInputElement;
  fireEvent.change(typed, { target: { value: "18" } });
  await act(async () => { go(); await wait; });
  expect(typed.value).toBe("18");
});
it("a bet that can't be opened goes back to the search and says so", async () => {
  wait = Promise.reject(new Error("offline"));
  wait.catch(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ markets: [{ id: "kalshi:KXNBAGAME-X", question: "Lakers to beat Celtics", side_index: 0, outcome: "Kalshi", pays: 1.5 }] }))));
  render(<AddBet onClose={() => {}} stake={10} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "lakers" } });
  fireEvent.click(await screen.findByTestId("add-bet-hit"));
  expect(await screen.findByText(/Couldn't open that bet/)).toBeTruthy();
  expect(screen.getByRole("searchbox")).toBeTruthy();
});

it("Save waits for the bet, and Back meanwhile saves nothing", async () => {
  let go = () => {};
  const hold = () => { wait = new Promise<void>((ok) => { go = ok; }); };
  hold();
  await pick();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  await act(async () => { go(); await wait; });
  expect(insert).not.toHaveBeenCalled();
  cleanup();
  hold();
  await pick();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(insert).not.toHaveBeenCalled();
  await act(async () => { go(); await wait; });
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ question: "Celtics at Lakers", category: "sports", outcome: "Lakers" }));
});

it("a bet typed by hand: no stake yet is no \"$0 included\", and it pays what its saved card will say", () => {
  render(<AddBet onClose={() => {}} stake={10} />);
  fireEvent.click(screen.getByRole("button", { name: /can't find it/ }));
  const typed = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  typed("How much you bet, in dollars", "");
  expect(screen.getByText(/pays back, your bet included/)).toBeTruthy();
  typed("What did you bet on?", "Lakers and Celtics to win");
  typed("How much you bet, in dollars", "20");
  typed("What you get back if it wins, in dollars", "1250.5");
  expect(screen.getByText("62.53x")).toBeTruthy();   // the form said 62.52x and the card 62.53x (Dec 31)
});
