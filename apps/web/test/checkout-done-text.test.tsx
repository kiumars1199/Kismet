// @vitest-environment jsdom
// After Stripe Checkout (Dec 24): a 7-day free trial charges nothing, and the account page said "Payment confirmed. Your plan is active."
// A new customer reads that as a charge. A trial now says no charge today and when the first payment is; a real payment says what it did.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

let me: { tier: string; status: string | null } | null = null;
let asking: ((m: typeof me) => void) | null = null;   // when set by a test, loadMe waits for it
vi.mock("@/lib/me", () => ({ useMe: () => me, loadMe: () => (asking === null ? Promise.resolve(me) : new Promise((r) => { asking = r; })) }));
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

// Jan 1: an answer still on its way when they left Account loaded Account over the page they had gone to
it("an answer that comes after the page was left changes nothing", async () => {
  vi.useFakeTimers();
  const replace = vi.fn();
  vi.stubGlobal("location", { ...window.location, replace });
  const wrote = vi.spyOn(window.history, "replaceState");
  me = { tier: "free", status: null };
  asking = () => {};
  const { unmount } = render(<CheckoutStatus />);
  await act(async () => { await vi.advanceTimersByTimeAsync(2_100); });   // the first ask is out
  const answer = asking as (m: typeof me) => void;
  unmount();   // they tapped Today
  await act(async () => { answer({ tier: "pro", status: "trialing" }); await Promise.resolve(); await Promise.resolve(); });
  expect(replace).not.toHaveBeenCalled();
  expect(wrote).not.toHaveBeenCalled();
  asking = null; vi.useRealTimers(); vi.unstubAllGlobals(); wrote.mockRestore();
});

// Jan 1: the mark stayed in the address, so a tab brought back days later said "Payment confirmed" again, with no new payment.
describe("the mark leaves the address once the line has been seen and the page is put away", () => {
  const hide = (state: "hidden" | "visible") => { Object.defineProperty(document, "visibilityState", { value: state, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
  afterEach(() => { hide("visible"); window.history.replaceState(null, "", "/"); });
  it("stays while the page is looked at, goes when the phone is locked or another app opened", () => {
    window.history.replaceState(null, "", "/account?checkout=success");
    me = { tier: "pro", status: "trialing" };
    render(<CheckoutStatus ends="January 8, 2027" />);
    expect(window.location.search).toBe("?checkout=success");
    hide("visible");
    expect(window.location.search).toBe("?checkout=success");
    hide("hidden");
    expect(window.location.pathname + window.location.search).toBe("/account");
    expect(screen.getByTestId("checkout-status").textContent).toMatch(/free trial has started/);   // what is on screen is not touched
  });
  it("goes when the page is left", () => {
    window.history.replaceState(null, "", "/account?checkout=success");
    me = { tier: "premium", status: "active" };
    render(<CheckoutStatus />);
    window.dispatchEvent(new Event("pagehide"));
    expect(window.location.pathname + window.location.search).toBe("/account");
  });
  it("not while the plan is still being confirmed: the wait must survive a glance at another app", () => {
    window.history.replaceState(null, "", "/account?checkout=success");
    me = { tier: "free", status: null };
    render(<CheckoutStatus />);
    hide("hidden");
    expect(window.location.search).toBe("?checkout=success");
  });
  it("never rewrites another page's address", () => {
    window.history.replaceState(null, "", "/pricing?checkout=success");
    me = { tier: "pro", status: "active" };
    render(<CheckoutStatus />);
    hide("hidden");
    expect(window.location.pathname).toBe("/pricing");
  });
});

