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
const update = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/lib/repo", () => ({ storeReady: async () => {}, getRepo: () => ({ journal: { update, remove: vi.fn() }, profileSnapshot: () => ({ default_stake_usd: 100 }) }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
const { JournalView } = await import("./JournalView");

afterEach(cleanup);

it("the payout is there from the first moment the dialog is on the page", async () => {
  render(<JournalView />);
  const seen: string[] = [];
  const watch = new MutationObserver(() => { const i = document.querySelector<HTMLInputElement>('[aria-label="What you get back if it wins, in dollars"]'); if (i) seen.push(i.getAttribute("value") ?? ""); });
  watch.observe(document.body, { childList: true, subtree: true, attributes: true });
  await act(async () => { screen.getAllByRole("button", { name: /^Mark result: / })[0]!.click(); });
  watch.disconnect();
  expect((document.querySelector('[aria-label="What you get back if it wins, in dollars"]') as HTMLInputElement).value).toBe("20");
  expect(seen).not.toContain("");
});

it("Save is off: it says why, and stops saying it once the box is right", async () => {
  render(<JournalView />);
  await act(async () => { screen.getAllByRole("button", { name: /^Mark result: / })[0]!.click(); });
  const back = screen.getByLabelText("What you get back if it wins, in dollars"), amount = screen.getByLabelText("How much you bet, in dollars");
  const off = () => (screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled;
  expect(off()).toBe(false);
  fireEvent.change(amount, { target: { value: "" } });
  expect(off()).toBe(true);
  expect(screen.getByText("Enter the amount you bet, up to $1,000,000.")).toBeTruthy();
  fireEvent.change(amount, { target: { value: "10" } });
  fireEvent.change(back, { target: { value: "9" } });
  expect(off()).toBe(true);
  expect(screen.getByText("What you get if it wins should be more than you bet.")).toBeTruthy();
  fireEvent.change(back, { target: { value: "16" } });
  expect(off()).toBe(false);
  expect(screen.queryByText(/^Enter |should be more/)).toBeNull();
});

const edit = async (r: JournalEntry, bet: string[], back?: string) => {
  rows[0] = r;
  render(<JournalView />);
  await act(async () => { screen.getAllByRole("button", { name: /^Mark result: / })[0]!.click(); });
  const box = screen.getByLabelText("What you get back if it wins, in dollars") as HTMLInputElement;
  if (back !== undefined) fireEvent.change(box, { target: { value: back } });
  for (const v of bet) fireEvent.change(screen.getByLabelText("How much you bet, in dollars"), { target: { value: v } });
  const shown = box.value;
  await act(async () => { screen.getByRole("button", { name: "Save" }).click(); });
  return { shown, saved: update.mock.calls.at(-1)![1] as Pick<JournalEntry, "price" | "shares" | "fee"> };
};
// 63% with a 1.65-point fee: $20 pays $30.94
const listed: JournalEntry = { ...row, price: 0.63, fee: 0.07 * 0.63 * 0.37, shares: 20 / (0.63 + 0.07 * 0.63 * 0.37) };

it("Dec 29: a corrected amount brings its payout along, at the same price", async () => {
  const { shown, saved } = await edit(listed, ["50", "5", "", "3", "30"]);
  expect(shown).toBe("46.42");
  expect(saved.price).toBe(0.63);
  expect(saved.fee).toBe(listed.fee);
  expect(saved.shares).toBeCloseTo(listed.shares * 1.5, 8);
});

it("Dec 29: the payout can be corrected, and the price behind it keeps the bet's fee rate", async () => {
  const { shown, saved } = await edit(listed, ["25"], "40");
  expect(shown).toBe("40");   // theirs, not ours
  expect(saved.shares).toBe(40);
  expect(saved.shares * (saved.price + saved.fee)).toBeCloseTo(25, 8);
  expect(saved.fee).toBeCloseTo(0.07 * saved.price * (1 - saved.price), 8);
});

it("nothing changed: Save leaves the bet's own figures as they were", async () => {
  const { saved } = await edit(listed, []);
  expect(saved).toMatchObject({ price: listed.price, shares: listed.shares, fee: listed.fee });
});
