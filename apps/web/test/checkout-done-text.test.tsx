// @vitest-environment jsdom
// After Stripe Checkout (Dec 24): a 7-day free trial charges nothing, and the account page said "Payment confirmed. Your plan is active."
// A new customer reads that as a charge. A trial now says no charge today and when the first payment is; a real payment says what it did.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let me: { tier: string; status: string | null } | null = null;
vi.mock("@/lib/me", () => ({ useMe: () => me, loadMe: async () => me }));
vi.mock("@/lib/telemetry", () => ({ track: () => {} }));
let profile = { onboarded_at: "2026-12-01T00:00:00Z" as string | null, favorite_topics: [] as string[] }, repoReady = true;
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => profile, useRepoReady: () => repoReady, useStoreState: () => (repoReady ? "ready" : "loading") }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const { CheckoutStatus, checkoutDoneText, CHECKOUT_NEXT, CHECKOUT_SETUP } = await import("@/components/auth/AccountActions");

afterEach(() => { cleanup(); me = null; profile = { onboarded_at: "2026-12-01T00:00:00Z", favorite_topics: [] }; repoReady = true; });

describe("the line after checkout", () => {
  it("a free trial: no charge today, and the date of the first payment", () => {
    me = { tier: "pro", status: "trialing" };
    render(<CheckoutStatus ends="December 31, 2026" />);
    const line = screen.getByTestId("checkout-status").textContent!;
    expect(line).toBe("Your free trial has started. No charge today. Your first payment is on December 31, 2026, unless you cancel before then.");
    expect(line).not.toMatch(/payment confirmed/i);
  });
  it("a free trial with no date yet still says no charge today", () => {
    expect(checkoutDoneText(true, null)).toBe("Your free trial has started. No charge today.");
  });
  it("a paid plan: payment confirmed, as before", () => {
    me = { tier: "premium", status: "active" };
    render(<CheckoutStatus ends="January 24, 2027" />);
    expect(screen.getByTestId("checkout-status").textContent).toBe("Payment confirmed. Your plan is active.");
  });
  it("while waiting for Stripe, the line names neither a payment nor a trial", () => {
    me = { tier: "free", status: null };
    render(<CheckoutStatus />);
    expect(screen.getByTestId("checkout-status").textContent).toBe("Confirming with Stripe…");
  });
  it("once the plan is active there is a way on: a button to Today (Dec 24)", () => {
    me = { tier: "pro", status: "trialing" };
    render(<CheckoutStatus ends="December 31, 2026" />);
    const next = screen.getByTestId("checkout-next") as HTMLAnchorElement;
    expect(next.textContent).toBe(CHECKOUT_NEXT);
    expect(next.getAttribute("href")).toBe("/");
    expect(next.className).not.toContain("invisible");
    expect(next.getAttribute("aria-hidden")).not.toBe("true");
  });
  it("someone who paid without going through setup is sent to it, and it ends on Today (Jan 1)", () => {
    me = { tier: "pro", status: "trialing" };
    profile = { onboarded_at: null, favorite_topics: [] };
    render(<CheckoutStatus ends="January 8, 2027" />);
    const next = screen.getByTestId("checkout-next") as HTMLAnchorElement;
    expect(next.textContent).toBe(CHECKOUT_SETUP);
    expect(CHECKOUT_SETUP).toBe("Pick your sports");
    expect(next.getAttribute("href")).toBe("/onboarding?next=%2F");
  });
  it("not while the profile is still loading, and not for someone who already picked topics", () => {
    me = { tier: "pro", status: "trialing" };
    profile = { onboarded_at: null, favorite_topics: [] }; repoReady = false;
    render(<CheckoutStatus />);
    expect(screen.getByTestId("checkout-next").className, "hidden until the profile is known, so it never changes under a thumb").toContain("invisible");
    cleanup();
    repoReady = true; profile = { onboarded_at: null, favorite_topics: ["sports.nfl"] };
    render(<CheckoutStatus />);
    expect(screen.getByTestId("checkout-next").getAttribute("href")).toBe("/");
  });
  it("while Stripe is still confirming, the button holds its space but can't be seen, tapped or tabbed to", () => {
    me = { tier: "free", status: null };
    render(<CheckoutStatus />);
    const next = screen.getByTestId("checkout-next");
    expect(next.className).toContain("invisible");
    expect(next.getAttribute("aria-hidden")).toBe("true");
    expect(next.getAttribute("tabindex")).toBe("-1");
  });
});
