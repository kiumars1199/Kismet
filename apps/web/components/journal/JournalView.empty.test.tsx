// @vitest-environment jsdom
// Dec 22: My bets told a Free user to tap "I placed this", a button Free doesn't have.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
afterEach(cleanup);

let ent = { known: true, can: (_: string) => false };
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ent }));
const none: never[] = [];
vi.mock("@/lib/repo/hooks", () => ({ useCollection: () => none, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
const { JournalView } = await import("./JournalView");

it("Free is told tracking comes with Pro; Pro is told which button to tap", () => {
  render(<JournalView />);
  expect(screen.getByTestId("mybets-empty").textContent).toContain("Tracking the bets you place comes with Pro.");
  expect(screen.getByTestId("mybets-empty").textContent).not.toContain("I placed this");
  cleanup();
  ent = { known: true, can: () => true };
  render(<JournalView />);
  expect(screen.getByTestId("mybets-empty").textContent).toContain("Tap “I placed this”");
});
