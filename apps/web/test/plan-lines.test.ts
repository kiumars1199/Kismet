// The Account page's plan lines, state by state (Jan 1).
import { describe, expect, it } from "vitest";
import { planLines } from "@/lib/billing/plan-lines";

const NOW = Date.parse("2027-01-01T12:00:00Z");
const later = "2027-02-01T00:00:00Z", past = "2026-03-03T00:00:00Z";
const of = (over: Partial<Parameters<typeof planLines>[0]>) => planLines({ tier: "pro", status: "active", current_period_end: later, cancel_at_period_end: false, gift: false, ...over }, NOW);

describe("planLines", () => {
  it("running plans read as before", () => {
    expect(of({})).toEqual({ status: "Active", date: "renews", billed: true });
    expect(of({ status: "trialing" })).toEqual({ status: "Free trial", date: "trial", billed: true });
    expect(of({ status: "past_due" })).toEqual({ status: "Payment failed: update your card", date: "renews", billed: true });
    expect(of({ cancel_at_period_end: true })).toEqual({ status: "Active", date: "ends", billed: true });
    expect(of({ status: "trialing", cancel_at_period_end: true }).date).toBe("ends");
  });
  it("a plan that ended long ago shows no date that has passed", () => {
    expect(of({ tier: "free", status: "canceled", current_period_end: past })).toEqual({ status: "Canceled", date: null, billed: true });
    expect(of({ tier: "free", status: "canceled", current_period_end: later }).date, "ended at once: access is gone already").toBeNull();
  });
  it("not renewing is never 'Renews'", () => {
    for (const status of ["unpaid", "incomplete", "paused", "incomplete_expired"]) expect(of({ tier: "free", status }).date, status).toBeNull();
    expect(of({ status: "paused" }).status).toBe("Paused");
    expect(of({ status: "incomplete_expired" }).status, "no raw Stripe word").toBeNull();
  });
  it("a gift over an old cancelled subscription is the gift: none of the old words, and no billing to manage", () => {
    expect(of({ status: "canceled", current_period_end: past, gift: true })).toEqual({ status: null, date: null, billed: false });
    expect(of({ status: "canceled", current_period_end: later, gift: true }), "cancelled mid-period: that date is not the gift's end").toEqual({ status: null, date: null, billed: false });
    expect(of({ status: "incomplete_expired", gift: true }).billed).toBe(false);
  });
  it("a gift on top of a running subscription keeps the subscription's lines", () => {
    expect(of({ tier: "premium", gift: true })).toEqual({ status: "Active", date: "renews", billed: true });
  });
  it("a gift over a subscription Stripe still holds (unpaid, paused, waiting) keeps Manage billing, with no date", () => {
    for (const status of ["unpaid", "paused", "incomplete"]) {
      const l = of({ status, gift: true });
      expect(l.billed, status).toBe(true);
      expect(l.date, status).toBeNull();
      expect(l.status, status).not.toBeNull();
    }
  });
  it("no subscription at all, and a missing date", () => {
    expect(of({ tier: "free", status: null, current_period_end: null })).toEqual({ status: null, date: null, billed: false });
    expect(of({ current_period_end: null })).toEqual({ status: "Active", date: null, billed: true });
  });
});
