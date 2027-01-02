// @vitest-environment jsdom
// Dec 22: My bets told a Free user to tap "I placed this", a button Free doesn't have.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
afterEach(cleanup);

let ent = { known: true, can: (_: string) => false };
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ent }));
const none: never[] = [];
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => none, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
const { JournalView } = await import("./JournalView");

it("Free is not sent to a button it does not have; Pro is told which one to tap", () => {
  render(<JournalView />);
  expect(screen.getAllByText(/track the bets you place/i)).toHaveLength(1);   // said once, with the link to Pro
  expect(screen.getByTestId("mybets-empty").textContent).not.toContain("I placed this");
  cleanup();
  ent = { known: true, can: () => true };
  render(<JournalView />);
  expect(screen.getByTestId("mybets-empty").textContent).toContain("tap “I placed this”");
});
