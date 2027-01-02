// Pricing FAQ, "What happens after the free trial?" (Dec 24). It told everyone "Pro and Premium start with 7 days free". The trial is once
// per account: the Terms say "if you haven't had one before" and the plan cards say "New here?". The answer now agrees with both.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TRIAL_NOTE } from "@/components/pricing/Plans";

const page = readFileSync("app/pricing/page.tsx", "utf8");
const terms = readFileSync("app/terms/page.tsx", "utf8");

describe("pricing FAQ: the trial is once per account", () => {
  it("says who gets the trial and when it stops being free", () => {
    expect(page).toContain("New to Pro or Premium? Your first 7 days are free, once per account. You add a card to start, and it is not charged during the trial. Cancel before the trial ends and you pay nothing.");
    // Jan 2: true only while checkout collects a card for a trial, which is Stripe's default: if that is ever switched off, this sentence goes
    expect(readFileSync("app/api/stripe/checkout/route.ts", "utf8")).not.toContain("payment_method_collection");
    expect(page).not.toContain("Pro and Premium start with 7 days free.");
    expect(page).not.toContain("Cancel before day 7");
  });
  it("the Refunds page says the same", () => {
    expect(readFileSync("app/refunds/page.tsx", "utf8")).toContain("7-day free trial if you haven&apos;t had one before: cancel during it");
  });
  it("agrees with the Terms and the plan cards", () => {
    expect(terms).toMatch(/7-day free trial if you haven&apos;t had one before/);
    expect(TRIAL_NOTE).toMatch(/^New here\?/);
  });
});
