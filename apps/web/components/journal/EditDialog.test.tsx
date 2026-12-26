// @vitest-environment jsdom
// Dec 23: Edit bet opened with an empty price for a moment, then filled it in: "62.5" typed that fast became "5062.5".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { JournalEntry } from "@/lib/repo/types";

const row: JournalEntry = {
  id: "a", market_id: "m", side_index: 0, outcome: "Yes", question: "Q?", category: "sports", niche: "nfl", price: 0.5, shares: 20, fee: 0,
  placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
};
const rows = [row];
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => rows, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
const { JournalView } = await import("./JournalView");

afterEach(cleanup);

it("the price is there from the first moment the dialog is on the page", async () => {
  render(<JournalView />);
  const seen: string[] = [];
  const watch = new MutationObserver(() => { const i = document.querySelector<HTMLInputElement>('[aria-label="Price paid, as a percent"]'); if (i) seen.push(i.getAttribute("value") ?? ""); });
  watch.observe(document.body, { childList: true, subtree: true, attributes: true });
  await act(async () => { screen.getAllByRole("button", { name: /^Mark result: / })[0]!.click(); });
  watch.disconnect();
  expect((document.querySelector('[aria-label="Price paid, as a percent"]') as HTMLInputElement).value).toBe("50");
  expect(seen).not.toContain("");
});

it("Save is off: it says why, and stops saying it once the box is right", async () => {
  render(<JournalView />);
  await act(async () => { screen.getAllByRole("button", { name: /^Mark result: / })[0]!.click(); });
  const price = screen.getByLabelText("Price paid, as a percent"), amount = screen.getByLabelText("Amount you bet, in dollars");
  const off = () => (screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled;
  expect(off()).toBe(false);
  fireEvent.change(amount, { target: { value: "" } });
  expect(off()).toBe(true);
  expect(screen.getByText("Enter the amount you bet, up to $1,000,000.")).toBeTruthy();
  fireEvent.change(amount, { target: { value: "10" } });
  fireEvent.change(price, { target: { value: "120" } });
  expect(off()).toBe(true);
  expect(screen.getByText("Enter a price between 0.1% and 99.9%.")).toBeTruthy();
  fireEvent.change(price, { target: { value: "60" } });
  expect(off()).toBe(false);
  expect(screen.queryByText(/^Enter /)).toBeNull();
});
