// @vitest-environment jsdom
// Dec 24: "More" stood right under "Loading your bets…". The bets then pushed it down, and a tap meant for it opened a bet.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({ store: "loading" as "loading" | "ready" | "failed" }));
vi.mock("@/lib/repo/hooks", async () => {
  const { DEFAULT_PROFILE } = await import("@/lib/repo/types");
  const none: never[] = [];
  return { useCollection: () => none, useProfile: () => DEFAULT_PROFILE, useStoreState: () => now.store, useRepoReady: () => now.store === "ready" };
});
const { JournalView } = await import("@/components/journal/JournalView");
afterEach(cleanup);

it("while the bets load there is nothing under them to tap; once they are in, or could not be loaded, More is back", () => {
  now.store = "loading";
  const { rerender } = render(<JournalView />);
  expect(screen.getByText("Loading your bets…")).toBeTruthy();
  expect(screen.queryByTestId("mybets-more")).toBeNull();
  for (const s of ["ready", "failed"] as const) {
    now.store = s;
    rerender(<JournalView key={s} />);
    expect(screen.getByTestId("mybets-more")).toBeTruthy();
  }
});
