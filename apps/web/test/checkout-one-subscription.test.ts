// One subscription per account (Dec 25): checkout refused nobody, so an account that was already paying could be given a second
// subscription's payment page (a second tab that still showed Free, or a request made by hand). Only the pricing page sent them to the
// billing portal instead.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { ALREADY_PAYING, alreadyPaying } from "@/lib/billing/stripe";

describe("alreadyPaying", () => {
  it.each(["trialing", "active", "past_due"])("a live subscription that is %s", (status) => {
    expect(alreadyPaying({ status, stripe_subscription_id: "sub_1" })).toBe(true);
  });
  it.each(["canceled", "incomplete", "incomplete_expired", "unpaid", "paused", "", null, undefined])("status %s can check out", (status) => {
    expect(alreadyPaying({ status, stripe_subscription_id: "sub_1" })).toBe(false);
  });
  it("no row, or a row with no Stripe subscription (never paid, or a gifted plan), can check out", () => {
    expect(alreadyPaying(null)).toBe(false);
    expect(alreadyPaying(undefined)).toBe(false);
    expect(alreadyPaying({})).toBe(false);
    expect(alreadyPaying({ status: "active", stripe_subscription_id: null })).toBe(false);
    expect(alreadyPaying({ status: "active", stripe_subscription_id: "" })).toBe(false);
  });
  it("the answer says where to go, and promises nothing", () => {
    expect(ALREADY_PAYING).toBe("You already have a plan. To change or cancel it, open Manage billing on your Account page.");
  });
});

describe("the checkout route", () => {
  const src = readFileSync(path.resolve(__dirname, "../app/api/stripe/checkout/route.ts"), "utf8");
  it("refuses a paying account before it makes a payment link or a Stripe session", () => {
    const guardAt = src.indexOf("if (alreadyPaying(sub))");
    expect(guardAt).toBeGreaterThan(-1);
    expect(src.slice(guardAt, guardAt + 140)).toContain("status: 409");
    expect(guardAt).toBeLessThan(src.indexOf("paymentLinkUrl(price, user)"));
    expect(guardAt).toBeLessThan(src.indexOf("checkout.sessions.create"));
    // and only after the account is known and the rate limit has had its say
    expect(guardAt).toBeGreaterThan(src.indexOf("await getUser()"));
    expect(guardAt).toBeGreaterThan(src.indexOf('guard(req, "checkout"'));
  });
});
