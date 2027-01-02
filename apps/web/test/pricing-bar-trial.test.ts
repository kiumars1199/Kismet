// The bar that sticks to the bottom of Pricing (Dec 24). A new visitor gets 7 days free and the cards say "Start trial", but the bar said
// "Get Pro · $119.99/yr": it read as a charge today. With the trial on offer the bar says the trial, and the price is what comes after.
import { describe, expect, it } from "vitest";
import { stickyText } from "@/components/pricing/PlansSticky";
import { TRIAL_NOTE, trialOffered, type PlanCtx } from "@/components/pricing/Plans";

const ctx = (o: Partial<PlanCtx>): PlanCtx => ({ demo: false, billing: true, signedIn: false, tier: "free", trialed: false, ...o }) as PlanCtx;

describe("pricing: the sticky bar", () => {
  it("trial on offer: the button names the trial, the price comes after", () => {
    expect(stickyText("Pro", "$119.99/yr", "$10", true)).toEqual({ button: "Start Pro trial · 7 days free", note: "Then $119.99/yr. That's $10/mo. Cancel anytime." });
    expect(stickyText("Premium", "$19.99/mo", null, true)).toEqual({ button: "Start Premium trial · 7 days free", note: "Then $19.99/mo. Cancel anytime." });
  });
  it("no trial (already used, or billing off): the price on the button, as before", () => {
    expect(stickyText("Pro", "$119.99/yr", "$10", false)).toEqual({ button: "Get Pro · $119.99/yr", note: "That's $10/mo. Cancel anytime." });
    expect(stickyText("Pro", "$11.99/mo", null, false)).toEqual({ button: "Get Pro · $11.99/mo", note: "Cancel anytime." });
  });
  it("it follows the same rule as the cards' Start trial button", () => {
    expect(trialOffered(ctx({}))).toBe(true);                                   // signed out
    expect(trialOffered(ctx({ signedIn: true }))).toBe(true);                   // Free, never had a trial
    expect(trialOffered(ctx({ signedIn: true, trialed: true }))).toBe(false);   // had one: no "7 days free" anywhere
    expect(trialOffered(ctx({ demo: true }))).toBe(false);
    expect(TRIAL_NOTE).toContain("7 days");
  });
});

// Dec 27: for a member who already has the chosen plan the bar was a bright "Your plan" button over the page: a call to buy what they have.
describe("the bar is for a plan the visitor can still get", () => {
  const base = { demo: false, auth: true, billing: true, signedIn: true } as const;
  it("already on the chosen plan, or on a bigger one: nothing to buy", async () => {
    const { alreadyHas } = await import("@/components/pricing/Plans");
    expect(alreadyHas({ ...base, tier: "pro" }, "pro")).toBe(true);
    expect(alreadyHas({ ...base, tier: "premium" }, "premium")).toBe(true);
    expect(alreadyHas({ ...base, tier: "premium" }, "pro")).toBe(true);
  });
  it("a visitor, a Free account, and a Pro member looking at Premium still get the bar", async () => {
    const { alreadyHas } = await import("@/components/pricing/Plans");
    expect(alreadyHas({ ...base, signedIn: false, tier: "free" }, "pro")).toBe(false);
    expect(alreadyHas({ ...base, tier: "free" }, "pro")).toBe(false);
    expect(alreadyHas({ ...base, tier: "free" }, "premium")).toBe(false);
    expect(alreadyHas({ ...base, tier: "pro" }, "premium")).toBe(false);
    expect(alreadyHas({ ...base, demo: true, tier: "premium" }, "pro")).toBe(false);   // demo mode: as before
  });
  it("the bar's file uses that rule", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("components/pricing/PlansSticky.tsx", "utf8")).toContain("if (!past || alreadyHas(ctx, chosen)) return null;");
  });
});
