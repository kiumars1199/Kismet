// @vitest-environment jsdom
// Dec 26: a dismissal whose save was lost was never sent again: the server drew the line on every visit and this browser took it away, so Today jumped.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const patch = vi.fn(async () => ({}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
vi.mock("./Tour", () => ({ Tour: () => null }));
vi.mock("@/lib/repo", () => ({ getRepo: () => ({ profile: { patch }, profileSnapshot: () => ({ onboarded_at: null, default_stake_usd: 100 }) }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ onboarded_at: null, favorite_topics: [] }), useRepoReady: () => true }));
const { NUDGE_KEY, OnboardingNudge } = await import("./OnboardingNudge");

beforeEach(() => { localStorage.clear(); patch.mockClear(); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const visit = async () => { await act(async () => { render(<OnboardingNudge initial />); }); };
const line = () => screen.queryByRole("complementary", { name: "Get started" });

it("a dismissal that couldn't be saved is saved on the next visit, once", async () => {
  patch.mockRejectedValueOnce(new Error("offline"));
  await visit();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dismiss" })); });
  expect(patch).toHaveBeenCalledTimes(1);
  expect(line()).toBeNull();
  cleanup();
  await visit();
  expect(line()).toBeNull();
  expect(patch).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem(NUDGE_KEY)).toBe("1");
  cleanup();
  await visit();
  expect(patch).toHaveBeenCalledTimes(2);
});
it("someone who dismissed nothing still sees the line, and nothing is saved for them", async () => {
  await visit();
  expect(line()).not.toBeNull();
  expect(patch).not.toHaveBeenCalled();
});
// Jan 1 (review): dismissing the reminder marks setup as done, and skipped the $10 a finished setup saves. The account kept the $100
// nobody chose, and "I placed this" on a card counting with $10 logged a $100 bet.
it("dismissing it saves the $10 usual bet too, when none was ever chosen", async () => {
  await visit();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dismiss" })); });
  expect(patch).toHaveBeenLastCalledWith(expect.objectContaining({ default_stake_usd: 10 }));
});

