// @vitest-environment jsdom
// Setup used before the account has loaded (a slow connection, a refresh on step 2; Jan 1). A choice went to this browser's own store,
// showed as chosen and was gone when the account arrived; and finishing could mark setup done without the account ever hearing of it,
// so the next sign-in opened setup again.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE, type Profile } from "@/lib/repo/types";

let row: Profile, ready = false, arrive: () => void = () => {};
const patch = vi.fn(async (p: Partial<Profile>) => (row = { ...row, ...p }));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/repo", () => ({
  DEMO_MODE: false, isRepoReady: () => ready,
  get repoReady() { return gate; },
  getRepo: () => ({ profile: { patch }, profileSnapshot: () => row }),
}));
let gate: Promise<void> = Promise.resolve();
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => row, useRepoReady: () => true }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));
const { Onboarding } = await import("@/components/onboarding/Onboarding");

beforeEach(() => {
  history.replaceState(null, "", "/onboarding"); patch.mockClear(); replace.mockClear();
  row = { ...DEFAULT_PROFILE, default_stake_usd: 100 }; ready = false;
  gate = new Promise<void>((r) => { arrive = () => { ready = true; r(); }; });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

it("a stake tapped before the account loads is sent again once it has", async () => {
  render(<Onboarding />);
  fireEvent.click(screen.getAllByRole("button", { name: "Next" }).at(-1)!);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$25" })); });
  expect(patch).toHaveBeenCalledTimes(1);   // shown at once, as before
  await act(async () => { arrive(); await gate; await Promise.resolve(); await Promise.resolve(); });
  expect(patch).toHaveBeenCalledTimes(2);
  expect(patch.mock.calls[1]![0]).toEqual({ default_stake_usd: 25 });
});

it("with the account loaded a choice is sent once", async () => {
  arrive();
  render(<Onboarding />);
  fireEvent.click(screen.getAllByRole("button", { name: "Next" }).at(-1)!);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "$25" })); });
  expect(patch).toHaveBeenCalledTimes(1);
});

it("finishing while the account never loads does not write setup as done", async () => {
  vi.useFakeTimers();
  render(<Onboarding />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Skip setup" })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
  expect(patch.mock.calls.some(([p]) => "onboarded_at" in (p as object))).toBe(false);
  expect(row.onboarded_at).toBeNull();
});
