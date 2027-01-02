// @vitest-environment jsdom
// Jan 2: step 1 of setup says whose account this is ("New account for a@b.com. Not your address? Sign out"), for someone who made a
// new account by mistyping their email. It said "New account" to members who had finished setup long ago and opened it again.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const prof = { onboarded_at: null as string | null, ready: true };
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/repo", () => ({ DEMO_MODE: false, repoReady: Promise.resolve(), isRepoReady: () => true, getRepo: () => ({ profile: { patch: vi.fn(async () => ({ favorite_topics: [] })) }, profileSnapshot: () => ({ onboarded_at: prof.onboarded_at, default_stake_usd: 25 }) }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: [], default_stake_usd: 25, onboarded_at: prof.onboarded_at }), useRepoReady: () => prof.ready }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));
vi.mock("@/lib/me", async (orig) => ({ ...(await orig<typeof import("@/lib/me")>()), useMe: () => ({ user: { id: "u1", email: "sam@example.com" } }) }));
const { Onboarding } = await import("@/components/onboarding/Onboarding");

afterEach(cleanup);

it("a first-time member is told it is a new account, with the way out", () => {
  prof.onboarded_at = null;
  history.replaceState(null, "", "/onboarding");
  render(<Onboarding />);
  expect(screen.getByTestId("onboarding-whose").textContent).toBe("New account for sam@example.com.");
  expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
});

it("a member who finished setup before is not called new", () => {
  prof.onboarded_at = "2026-11-01T00:00:00.000Z";
  history.replaceState(null, "", "/onboarding");
  render(<Onboarding />);
  expect(screen.getByTestId("onboarding-whose").textContent).toBe("Signed in as sam@example.com.");
  expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
});

it("says nothing until the account's own profile has loaded (no 'New account' that then changes its mind)", () => {
  prof.onboarded_at = null;
  prof.ready = false;
  history.replaceState(null, "", "/onboarding");
  render(<Onboarding />);
  expect(screen.queryByTestId("onboarding-whose")).toBeNull();
  expect(screen.getByTestId("onboarding-account").className).toContain("min-h-10");   // its room is kept: nothing moves when it arrives
  prof.ready = true;
});
