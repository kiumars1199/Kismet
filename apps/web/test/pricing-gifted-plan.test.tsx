// @vitest-environment jsdom
// Pricing, on a paid plan nobody is billed for (the invite reward, a comp, an admin account). "Switch to Pro" asked Stripe's billing portal
// for an account that does not exist and answered "No billing account yet" (Dec 25). A plan below theirs now says it is included; a plan
// above theirs is bought like any other. Someone billed through Stripe still changes plan in the portal.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/lib/telemetry", () => ({ track: vi.fn() }));
import { PlanButton, type PlanCtx } from "@/components/pricing/Plans";
import { noSubscription, otherPlanAction } from "@/lib/billing/plan-action";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const ctx = (over: Partial<PlanCtx>): PlanCtx => ({ demo: false, auth: true, billing: true, signedIn: true, tier: "free", trialed: false, ...over });
const calls = () => { const f = vi.fn((_url: string) => Promise.resolve(new Response(JSON.stringify({ error: "x" }), { status: 400 }))); vi.stubGlobal("fetch", f); return f; };

describe("noSubscription", () => {
  it("only a signed-in paid plan with no Stripe status", () => {
    expect(noSubscription({ user: { id: "u" }, tier: "premium", status: null })).toBe(true);
    expect(noSubscription({ user: { id: "u" }, tier: "pro" })).toBe(true);
    expect(noSubscription({ user: { id: "u" }, tier: "premium", status: "active" })).toBe(false);
    expect(noSubscription({ user: { id: "u" }, tier: "pro", status: "trialing" })).toBe(false);
    expect(noSubscription({ user: { id: "u" }, tier: "free", status: null })).toBe(false);
    expect(noSubscription({ user: null, tier: "premium", status: null })).toBe(false);
    expect(noSubscription({ user: { id: "u" }, tier: "premium", status: null, demo: true })).toBe(false);
  });
  // Jan 1: cancelled long ago, then given Pro by Kismet. "canceled" read as billed, and "Switch to Premium" opened an empty portal.
  it("a subscription that is over is no subscription; one Stripe still holds is", () => {
    expect(noSubscription({ user: { id: "u" }, tier: "pro", status: "canceled" })).toBe(true);
    expect(noSubscription({ user: { id: "u" }, tier: "pro", status: "incomplete_expired" })).toBe(true);
    for (const status of ["past_due", "unpaid", "paused", "incomplete"]) expect(noSubscription({ user: { id: "u" }, tier: "pro", status }), status).toBe(false);
    expect(noSubscription({ user: { id: "u" }, tier: "free", status: "canceled" }), "a free ex-subscriber is not on a gifted plan").toBe(false);
  });
  it("so a gifted Pro with an old cancelled subscription buys Premium at checkout, not through the portal", () => {
    const noSub = noSubscription({ user: { id: "u" }, tier: "pro", status: "canceled" });
    expect(otherPlanAction("premium", "pro", noSub)).toBe("checkout");
  });
});

describe("otherPlanAction", () => {
  it("billed through Stripe: always the portal", () => {
    expect(otherPlanAction("pro", "premium", false)).toBe("portal");
    expect(otherPlanAction("premium", "pro", false)).toBe("portal");
  });
  it("not billed: the plan below is included, the plan above is bought", () => {
    expect(otherPlanAction("pro", "premium", true)).toBe("included");
    expect(otherPlanAction("premium", "pro", true)).toBe("checkout");
  });
});

describe("the plan button", () => {
  it("gifted Premium, Pro card: says it is included, links to Account, and calls nothing", () => {
    const f = calls();
    render(<PlanButton id="pro" annual={false} ctx={ctx({ tier: "premium", noSub: true })} featured />);
    const a = screen.getByRole("link", { name: "Included in your plan" });
    expect(a.getAttribute("href")).toBe("/account");
    expect(screen.queryByRole("button")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("gifted Pro, Premium card: opens a checkout for Premium, never the portal", async () => {
    const f = calls();
    render(<PlanButton id="premium" annual ctx={ctx({ tier: "pro", noSub: true })} featured={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Get Premium" }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    expect(f.mock.calls[0][0]).toBe("/api/stripe/checkout");
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toEqual({ price: "premium_yearly" });
  });
  it("billed Premium, Pro card: still Switch to Pro through the portal", async () => {
    const f = calls();
    render(<PlanButton id="pro" annual={false} ctx={ctx({ tier: "premium", noSub: false })} featured />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to Pro" }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    expect(f.mock.calls[0][0]).toBe("/api/stripe/portal");
  });
  it("Free: unchanged", async () => {
    const f = calls();
    render(<PlanButton id="pro" annual={false} ctx={ctx({})} featured />);
    fireEvent.click(screen.getByRole("button", { name: "Start trial" }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    expect(f.mock.calls[0][0]).toBe("/api/stripe/checkout");
  });
});
