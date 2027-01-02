// @vitest-environment jsdom
// Dec 31: a new account's usual bet was $100, which nobody had chosen, so "I placed this" on a card saying "$10 → $10.99" saved a $100 bet.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE, type Profile } from "@/lib/repo/types";

let row: Profile;
const patch = vi.fn(async (p: Partial<Profile>) => (row = { ...row, ...p }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {} }) }));
vi.mock("@/lib/repo", () => ({ DEMO_MODE: true, repoReady: Promise.resolve(), isRepoReady: () => true, getRepo: () => ({ profile: { patch }, profileSnapshot: () => row }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => row, useRepoReady: () => true }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));
const { Onboarding } = await import("@/components/onboarding/Onboarding");

const open = (over: Partial<Profile>) => { history.replaceState(null, "", "/onboarding"); patch.mockClear(); row = { ...DEFAULT_PROFILE, default_stake_usd: 100, ...over }; return render(<Onboarding />); };
const step2 = () => fireEvent.click(screen.getAllByRole("button", { name: "Next" }).at(-1)!);
const pressed = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);
const skip = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Skip setup" })); });
afterEach(() => { cleanup(); localStorage.clear(); });   // "an amount was picked" is kept in the browser: a new browser per test

it("the browser's own default is $10", () => expect(DEFAULT_PROFILE.default_stake_usd).toBe(10));
it("a first setup shows $10, and skipping saves it", async () => {
  open({}); step2();
  expect(pressed()).toEqual(["$10"]);
  await skip();
  expect(row.default_stake_usd).toBe(10);
  expect(row.onboarded_at).toBeTruthy();
});
it("$100 chosen here stays $100", async () => {
  const { rerender } = open({}); step2();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$100" })); });
  rerender(<Onboarding />);
  expect(pressed()).toEqual(["$100"]);
  await skip();
  expect(row.default_stake_usd).toBe(100);
});
it("an amount saved before, or a setup opened again, is left alone", async () => {
  for (const over of [{ default_stake_usd: 50 }, { onboarded_at: "2026-12-01T00:00:00Z" }]) {
    open(over);
    await skip();
    expect(patch.mock.calls[0]![0]).not.toHaveProperty("default_stake_usd");
    cleanup();
  }
});
// Jan 1: "0" or "." in the Other field counted as a choice with nothing saved: the never-chosen $100 lit up and the $10 was not written.
it("a zero typed in Other is no amount: $10 stays shown and is what gets saved", async () => {
  const { rerender } = open({}); step2();
  await act(async () => { fireEvent.change(screen.getByLabelText("Other stake in dollars"), { target: { value: "0" } }); });
  rerender(<Onboarding />);
  expect(pressed()).toEqual(["$10"]);
  expect(patch).not.toHaveBeenCalled();
  await skip();
  expect(row.default_stake_usd).toBe(10);
});
// Jan 1 (review): that zero must not undo a choice already made. $100 tapped, then "0" typed: the end of setup wrote $10 over it.
it("$100 chosen, then a zero typed in Other: still $100", async () => {
  const { rerender } = open({}); step2();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$100" })); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Other stake in dollars"), { target: { value: "0" } }); });
  rerender(<Onboarding />);
  await skip();
  expect(row.default_stake_usd).toBe(100);
});
// Jan 1 (review): "picked" lived only as long as the page. $100 tapped, a reload, and the end of setup wrote $10 over it.
it("$100 chosen, then the page is loaded again: still shown, and still $100 at the end", async () => {
  open({}); step2();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$100" })); });
  cleanup();
  const saved = row;
  history.replaceState(null, "", "/onboarding"); patch.mockClear(); row = saved;
  render(<Onboarding />); step2();
  expect(pressed()).toEqual(["$100"]);
  await skip();
  expect(row.default_stake_usd).toBe(100);
});
// Jan 1 (review): every key typed is saved, so "75" typed and deleted left $7 on the account with the box empty
it("an amount typed in Other and deleted again goes back to what was there before", async () => {
  const { rerender } = open({}); step2();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$50" })); });
  rerender(<Onboarding />);
  const box = () => screen.getByLabelText("Other stake in dollars");
  for (const v of ["7", "75", "7", ""]) { await act(async () => { fireEvent.change(box(), { target: { value: v } }); }); rerender(<Onboarding />); }
  expect(row.default_stake_usd).toBe(50);
  expect(pressed()).toEqual(["$50"]);
});
it("the same on a first setup with nothing chosen: $10 is shown again and saved at the end, not $7", async () => {
  const { rerender } = open({}); step2();
  const box = () => screen.getByLabelText("Other stake in dollars");
  for (const v of ["7", ""]) { await act(async () => { fireEvent.change(box(), { target: { value: v } }); }); rerender(<Onboarding />); }
  expect(pressed()).toEqual(["$10"]);
  await skip();
  expect(row.default_stake_usd).toBe(10);
});
// Jan 1 (review): an amount whose save failed was still marked as chosen, so the never-chosen $100 lit up and was kept at the end.
it("an amount whose save fails is not a choice: $10 is shown again, and saved at the end", async () => {
  const { rerender } = open({}); step2();
  patch.mockImplementationOnce(async () => { throw new Error("offline"); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$25" })); });
  rerender(<Onboarding />);
  expect(screen.getByRole("alert").textContent).toBe("Couldn't save that. Check your connection, then try again.");
  expect(pressed()).toEqual(["$10"]);
  await skip();
  expect(row.default_stake_usd).toBe(10);
});
it("a failed save does not undo an amount really chosen before it", async () => {
  const { rerender } = open({}); step2();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$100" })); });
  patch.mockImplementationOnce(async () => { throw new Error("offline"); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$25" })); });
  rerender(<Onboarding />);
  expect(pressed()).toEqual(["$100"]);
  await skip();
  expect(row.default_stake_usd).toBe(100);
});
it("a failed save that is followed by one that works leaves the second as the choice", async () => {
  const { rerender } = open({}); step2();
  let fail: (e: Error) => void = () => {};
  patch.mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$25" })); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$100" })); });
  await act(async () => { fail(new Error("offline")); });
  rerender(<Onboarding />);
  expect(pressed()).toEqual(["$100"]);
  await skip();
  expect(row.default_stake_usd).toBe(100);
});
it("two saves in a row that both fail leave nothing chosen", async () => {
  const { rerender } = open({}); step2();
  patch.mockImplementationOnce(async () => { throw new Error("offline"); }).mockImplementationOnce(async () => { throw new Error("offline"); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$25" })); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$50" })); });
  rerender(<Onboarding />);
  expect(pressed()).toEqual(["$10"]);
  await skip();
  expect(row.default_stake_usd).toBe(10);
});
