// The billing period Pricing shows a member ("Your plan · billed monthly") is passed only for a plan that is being billed, by the Account
// page's own rule. The subscriptions row keeps its period after a subscription ends, so a gifted or ending plan read as "billed monthly".
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ authEnabled: () => true, getMe: async () => { throw new Error("not used: me is passed in"); } }));
vi.mock("@/lib/billing/stripe", () => ({ billingMode: () => "test" }));
vi.mock("@/lib/config", async (orig) => ({ ...(await orig<typeof import("@/lib/config")>()), DEMO_MODE: false }));

const { planCtx } = await import("@/lib/billing/planCtx");
const user = { id: "u1", email: "a@example.com" };
const paying = { user, tier: "pro" as const, status: "active", billing_interval: "month" as const, cancel_at_period_end: false, gift_ends: null, trialed: true };
type Arg = Parameters<typeof planCtx>[0];

describe("planCtx: how the member's plan is billed", () => {
  it("a plan being billed: the period is passed (active, trialing, past due)", async () => {
    for (const status of ["active", "trialing", "past_due"]) expect((await planCtx({ ...paying, status } as Arg)).interval).toBe("month");
    expect((await planCtx({ ...paying, billing_interval: "year" } as Arg)).interval).toBe("year");
  });
  it("not passed for a plan nobody bills: ending, gifted, ended, Free, or with no period on record", async () => {
    expect((await planCtx({ ...paying, cancel_at_period_end: true } as Arg)).interval).toBeNull();
    expect((await planCtx({ ...paying, gift_ends: "2027-02-01T00:00:00Z" } as Arg)).interval).toBeNull();
    expect((await planCtx({ ...paying, status: "canceled" } as Arg)).interval).toBeNull();
    expect((await planCtx({ ...paying, status: null } as Arg)).interval).toBeNull();
    expect((await planCtx({ ...paying, tier: "free" } as Arg)).interval).toBeNull();
    expect((await planCtx({ ...paying, billing_interval: null } as Arg)).interval).toBeNull();
    expect((await planCtx({ user, tier: "pro" } as Arg)).interval).toBeNull();   // a `me` passed without its status
  });
});
