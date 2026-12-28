// The Account page says "Billed yearly" or "Billed monthly" (Dec 28). The period comes from the subscriptions row, and only a value
// we know is passed on: a row from before the column existed, or anything unexpected in it, says nothing.
import { describe, expect, it } from "vitest";
import { meOf } from "@/lib/auth/server";

const user = { id: "u1", email: "someone@example.com" } as Parameters<typeof meOf>[0];

describe("meOf: billing_interval", () => {
  it.each([["year", "year"], ["month", "month"]] as const)("%s is passed on", (stored, shown) => {
    expect(meOf(user, { tier: "pro", status: "active", billing_interval: stored }).billing_interval).toBe(shown);
  });
  it.each([undefined, null, "", "week", "YEAR", 12, {}])("%j says nothing", (stored) => {
    expect(meOf(user, { tier: "pro", status: "active", billing_interval: stored }).billing_interval).toBeNull();
  });
  it("no subscriptions row: nothing", () => {
    expect(meOf(user, null).billing_interval).toBeNull();
  });
});
