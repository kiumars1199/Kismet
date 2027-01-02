// @vitest-environment jsdom
// A gifted plan with an end date (the one-month invite reward, a comp with an expiry): the Account page said the plan was a gift but never
// when it ends (Dec 25). It says the date now. A gift with no end, a paid plan and a finished gift say nothing new.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/me", () => ({ useMe: () => null, loadMe: vi.fn() }));
vi.mock("@/lib/telemetry", () => ({ track: vi.fn() }));
import { AccountActions, giftNote } from "@/components/auth/AccountActions";
import { giftEnds } from "@/lib/entitlements";

afterEach(cleanup);
const NOW = Date.parse("2026-12-25T12:00:00Z");
const LATER = "2027-01-06T00:00:00Z";

describe("giftEnds", () => {
  it("a live gift above the paid plan, with an end: that end", () => {
    expect(giftEnds({ tier: "free", comp_tier: "premium", comp_expires_at: LATER }, NOW)).toBe(LATER);
    expect(giftEnds({ tier: "pro", comp_tier: "premium", comp_expires_at: LATER }, NOW)).toBe(LATER);
  });
  it("no end date, no gift, a finished gift, or a date that is not one: null", () => {
    expect(giftEnds({ tier: "free", comp_tier: "premium", comp_expires_at: null }, NOW)).toBeNull();
    expect(giftEnds({ tier: "premium", comp_tier: null, comp_expires_at: LATER }, NOW)).toBeNull();
    expect(giftEnds({ tier: "free", comp_tier: "premium", comp_expires_at: "2026-12-01T00:00:00Z" }, NOW)).toBeNull();
    expect(giftEnds({ tier: "free", comp_tier: "premium", comp_expires_at: "soon" }, NOW)).toBeNull();
    expect(giftEnds(null, NOW)).toBeNull();
  });
  it("a paid plan at least as high is the plan they are on: the gift's end is not theirs", () => {
    expect(giftEnds({ tier: "premium", comp_tier: "premium", comp_expires_at: LATER }, NOW)).toBeNull();
    expect(giftEnds({ tier: "premium", comp_tier: "pro", comp_expires_at: LATER }, NOW)).toBeNull();
  });
});

describe("the Account line", () => {
  it("names the end date when there is one", () => {
    expect(giftNote("January 6, 2027")).toBe("Your plan was given to you by Kismet and runs until January 6, 2027. There's no subscription, so nothing to cancel or bill.");
    expect(giftNote(null)).toBe("Your plan was given to you by Kismet: there's no subscription, so nothing to cancel or bill.");
  });
  it("shows on a gifted plan, and never on a billed or a Free one", () => {
    const { rerender } = render(<AccountActions kind="billing" tier="premium" billing hasCustomer={false} giftEnds="January 6, 2027" />);
    expect(screen.getByTestId("billing-note").textContent).toContain("runs until January 6, 2027");
    rerender(<AccountActions kind="billing" tier="premium" billing hasCustomer giftEnds="January 6, 2027" />);
    expect(screen.getByTestId("billing-note").textContent).not.toContain("runs until");
    rerender(<AccountActions kind="billing" tier="free" billing hasCustomer={false} giftEnds="January 6, 2027" />);
    expect(screen.getByTestId("billing-note").textContent).toBe("No subscription, so nothing to cancel or bill.");
  });
});
