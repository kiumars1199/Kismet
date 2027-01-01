// @vitest-environment jsdom
// "Back" on Stripe's payment page landed on a Pricing that said nothing and had gone back to Pro and Yearly: someone who had been buying
// Premium, monthly, was now offered Pro, yearly, and nothing said whether they had been charged (independent read, Jan 1).
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/pricing", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { LEFT_NOTE, PlanButton, forgetOpening, leftParam, type PlanCtx } from "@/components/pricing/Plans";

afterEach(() => { cleanup(); forgetOpening(); window.history.replaceState(null, "", "/"); });
const free = { demo: false, auth: true, billing: true, signedIn: true, tier: "free" } as PlanCtx;

it("the plan that was left is read once and taken out of the address; anything else there is kept", () => {
  window.history.replaceState(null, "", "/pricing?left=premium_monthly&utm=x#top");
  expect(leftParam()).toEqual({ id: "premium", annual: false });
  expect(window.location.pathname + window.location.search + window.location.hash).toBe("/pricing?utm=x#top");
  expect(leftParam(), "a refresh says nothing of it").toBeNull();
  window.history.replaceState(null, "", "/pricing?left=pro_yearly");
  expect(leftParam()).toEqual({ id: "pro", annual: true });
});

it("a made-up value names no plan, and is still taken out", () => {
  for (const v of ["free_yearly", "premium", "pro_weekly", "", "<script>"]) {
    window.history.replaceState(null, "", `/pricing?left=${encodeURIComponent(v)}`);
    expect(leftParam(), v).toBeNull();
    expect(window.location.search, v).toBe("");
  }
});

it("the plan that was left says nothing was charged, under its own button only", () => {
  render(<><PlanButton id="premium" annual={false} ctx={free} featured={false} left /><PlanButton id="pro" annual={false} ctx={free} featured /></>);
  expect(screen.getByTestId("left-premium").textContent).toBe(LEFT_NOTE);
  expect(screen.getByTestId("left-premium").getAttribute("role")).toBe("status");
  expect(screen.queryByTestId("left-pro")).toBeNull();
  expect(LEFT_NOTE).toBe("Checkout wasn't finished, so nothing was charged.");
});

it("checkout's way back names the plan", () => {
  expect(readFileSync("app/api/stripe/checkout/route.ts", "utf8")).toContain("cancel_url: `${origin}/pricing?left=${price}`");
});
