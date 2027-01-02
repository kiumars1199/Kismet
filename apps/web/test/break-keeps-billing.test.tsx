// @vitest-environment jsdom
// Dec 25: during a break the whole site is the pause screen, so a paying member could not cancel a plan that renewed in the middle of it.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import { PauseCard } from "@/components/account/PauseCard";
import { PauseScreen } from "@/components/account/PauseScreen";
import { planRenews } from "@/lib/account/pause";
afterEach(cleanup);

const until = "2027-01-24T12:00:00Z";
it("the pause screen: billing in reach with a subscription, nothing about it (and no upsell) without one", () => {
  render(<PauseScreen until={until} help={null} billing renews />);
  expect(screen.getByRole("button", { name: "Manage billing or cancel" })).toBeTruthy();
  expect(document.body.textContent).toContain("Your plan keeps renewing, unless you cancel it.");
  cleanup();
  render(<PauseScreen until={until} help={null} />);
  expect(screen.queryByTestId("manage-billing")).toBeNull();
  expect(document.body.textContent).not.toMatch(/renewing|Upgrade|Get Premium/);
});

it("Take a break says what stops, and that a renewing plan doesn't", () => {
  render(<PauseCard renews />);
  expect(screen.getByTestId("pause-card").textContent).toContain("Alerts and the morning email stop too. Your plan keeps renewing during a break, unless you cancel it.");
  cleanup();
  render(<PauseCard />);
  expect(screen.getByTestId("pause-card").textContent).not.toContain("renewing");
});

it("renews: active, on trial or being retried, and not set to cancel", () => {
  for (const status of ["active", "trialing", "past_due"]) {
    expect(planRenews({ status, cancel_at_period_end: false }), status).toBe(true);
    expect(planRenews({ status, cancel_at_period_end: true }), status).toBe(false);
  }
  for (const status of [null, "canceled"]) expect(planRenews({ status, cancel_at_period_end: false }), String(status)).toBe(false);
});
