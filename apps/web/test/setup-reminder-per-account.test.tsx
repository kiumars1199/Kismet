// @vitest-environment jsdom
// "Setup is done here" was the browser's note, not the account's (Jan 2). A second account on the same phone never saw "Choose your
// topics"; and if the first account's save had failed, the second one's first visit to Today wrote "setup done" and a $10 usual bet
// into its own profile. The note carries the account it was made for.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const patch = vi.fn(async () => ({}));
const who = { id: null as string | null };
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
vi.mock("@/components/onboarding/Tour", () => ({ Tour: () => null }));
vi.mock("@/lib/repo", () => ({ getRepo: () => ({ profile: { patch }, profileSnapshot: () => ({ onboarded_at: null, default_stake_usd: 100 }) }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ onboarded_at: null, favorite_topics: [] }), useRepoReady: () => true }));
vi.mock("@/lib/me", () => { const me = () => (who.id ? { user: { id: who.id, email: "x@example.com" } } : null); return { useMe: me, currentMe: me }; });
const { NUDGE_KEY, OnboardingNudge, readDone, rememberDone } = await import("@/components/onboarding/OnboardingNudge");

beforeEach(() => { localStorage.clear(); patch.mockClear(); who.id = null; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const visit = async () => { await act(async () => { render(<OnboardingNudge initial />); }); };
const line = () => screen.queryByRole("complementary", { name: "Get started" });

it("one account dismisses it; another account on the same phone still gets the line, and nothing is saved to it", async () => {
  who.id = "account-a";
  await visit();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dismiss" })); });
  expect(patch).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(NUDGE_KEY)).toBe("1:account-a");
  cleanup();
  patch.mockClear();
  who.id = "account-b";
  await visit();
  expect(line()).not.toBeNull();
  expect(patch).not.toHaveBeenCalled();
  // and the first account, back again, still has it gone
  cleanup();
  who.id = "account-a";
  await visit();
  expect(line()).toBeNull();
  expect(patch).not.toHaveBeenCalled();
});

it("a save that failed for one account is never made on another's profile; it is made for its own account on its next visit", async () => {
  who.id = "account-a";
  patch.mockRejectedValueOnce(new Error("offline"));
  await visit();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dismiss" })); });
  expect(localStorage.getItem(NUDGE_KEY)).toBe("save:account-a");
  cleanup();
  patch.mockClear();
  who.id = "account-b";
  await visit();
  expect(patch, "not on account B").not.toHaveBeenCalled();
  expect(line()).not.toBeNull();
  cleanup();
  who.id = "account-a";
  await visit();
  expect(patch).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(NUDGE_KEY)).toBe("1:account-a");
});

it("until the account is known, a named note hides the line (no jump) but saves nothing; a note with no name counts as before", () => {
  who.id = "account-a";
  rememberDone(false);
  expect(readDone(undefined)).toEqual({ hidden: true, pending: false });
  expect(readDone("account-a")).toEqual({ hidden: true, pending: true });
  expect(readDone("account-b")).toEqual({ hidden: false, pending: false });
  localStorage.setItem(NUDGE_KEY, "save");   // made before this, or with accounts off
  expect(readDone("anyone")).toEqual({ hidden: true, pending: true });
  localStorage.setItem(NUDGE_KEY, "1");
  expect(readDone(undefined)).toEqual({ hidden: true, pending: false });
  localStorage.removeItem(NUDGE_KEY);
  expect(readDone("account-a")).toEqual({ hidden: false, pending: false });
});
