// @vitest-environment jsdom
// The sign-in ended while Pricing was open (signed out in another tab, or the session ran out). "Start trial" answered "Sign in to use
// this." and stayed where it was: a dead end on the button that takes payment (Dec 25).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/pricing", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { PlanButton, SIGN_IN_ENDED, forgetOpening, signInAgainHref, type PlanCtx } from "@/components/pricing/Plans";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetOpening(); });   // the one-checkout lock lasts as long as the page: a new page per test

const free = { demo: false, auth: true, billing: true, signedIn: true, tier: "free" } as PlanCtx;
const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status < 400, status, json: async () => body })));
const went = () => { const assign = vi.fn(); vi.stubGlobal("location", { ...window.location, assign }); return assign; };
const tap = async () => { await act(async () => { fireEvent.click(screen.getByRole("button")); }); };

describe("where it goes", () => {
  it("Log in, then back to Pricing with the plan chosen", () => {
    expect(signInAgainHref("pro_monthly")).toBe("/login?next=%2Fpricing%3Fstart%3Dpro_monthly");
    expect(signInAgainHref(null)).toBe("/login?next=%2Fpricing");
  });
});

describe("the plan button when the sign-in ended under it", () => {
  it("a tap goes to Log in and back to this plan, with no error left on the page", async () => {
    answer(401, { error: "Sign in to use this.", signin: "/login" });
    const assign = went();
    render(<PlanButton id="premium" annual ctx={free} featured={false} />);
    await tap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/login?next=%2Fpricing%3Fstart%3Dpremium_yearly");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Sign in to use this.")).toBeNull();
  });
  it("a paying user switching plans goes to Log in and back to Pricing", async () => {
    answer(401, { error: "Sign in to use this." });
    const assign = went();
    render(<PlanButton id="premium" annual={false} ctx={{ ...free, tier: "pro" } as PlanCtx} featured={false} />);
    await tap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/login?next=%2Fpricing");
  });
  it("checkout the page opened by itself (back from signing in) is not sent round again: it says what to do", async () => {
    answer(401, { error: "Sign in to use this." });
    const assign = went();
    await act(async () => { render(<PlanButton id="pro" annual={false} ctx={free} featured resume />); });
    await act(async () => {});
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(SIGN_IN_ENDED);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
  });
  it("any other refusal still shows its own words, and checkout still opens when all is well", async () => {
    answer(400, { error: "You already used your free trial." });
    let assign = went();
    render(<PlanButton id="pro" annual={false} ctx={free} featured />);
    await tap();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("You already used your free trial.");
    cleanup(); vi.unstubAllGlobals();
    answer(200, { url: "https://checkout.stripe.com/c/pay/x" });
    assign = went();
    render(<PlanButton id="pro" annual={false} ctx={free} featured />);
    await tap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("https://checkout.stripe.com/c/pay/x");
  });
});
