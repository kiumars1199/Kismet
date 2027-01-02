// Jan 2: Pricing never said a refund exists. Its short answer must never promise more than the policy page does.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { refundShort } from "@/lib/refund-short";
import { SITE } from "@/lib/site";

const policyPage = readFileSync("app/refunds/page.tsx", "utf8");
const pricing = readFileSync("app/pricing/page.tsx", "utf8");

describe("Pricing answers \"Can I get a refund?\"", () => {
  it("asks the question and links the policy", () => {
    expect(pricing).toContain('q: "Can I get a refund?"');
    expect(pricing).toContain('href="/refunds"');
    expect(pricing).toContain("refundShort(SITE.refundPolicy)");
  });
  it("the policy in force has a short answer", () => {
    expect(refundShort(SITE.refundPolicy)).toBeTruthy();
  });
  it("each short answer states only what the policy page states", () => {
    expect(policyPage).toContain("If you ask within 7 days of your first paid charge, we refund it in full. Renewal charges are not refunded");
    expect(refundShort("first_charge_7_days")).toBe("Yes, for your first payment: ask within 7 days of it and we refund it in full. Renewals are not refunded.");
    expect(policyPage).toContain("Payments are not refunded. Cancelling stops future renewals, and you keep your plan until the period you paid for ends.");
    expect(refundShort("none")).toMatch(/^No\. Payments are not refunded\./);
    expect(policyPage).toContain("If you cancel mid-period, we refund the unused part of that period, worked out by the day.");
    expect(refundShort("prorated")).toMatch(/^Yes\. If you cancel mid-period, we refund the unused part/);
  });
  it("an owner-written policy gets no invented summary", () => {
    expect(refundShort("We refund on Tuesdays.")).toBeNull();
    expect(refundShort("")).toBeNull();
  });
});
