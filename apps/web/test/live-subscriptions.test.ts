// What "Delete account" cancels (Jan 1): every subscription Stripe would still bill this account for, asked of Stripe itself.
import { describe, expect, it, vi } from "vitest";
import { clientRef, liveSubscriptionIds } from "@/lib/billing/stripe";

const SECRET = "whsec_test";
const list = <T,>(rows: T[]) => ({ autoPagingToArray: async () => rows });
const ref = (user: string) => clientRef(user, Date.now(), SECRET)!;

describe("liveSubscriptionIds", () => {
  it("with a Stripe customer: its subscriptions that can still bill, not the ended ones, and the last day's paid pages too", async () => {
    const subs = vi.fn(() => list([{ id: "sub_a", status: "active" }, { id: "sub_b", status: "canceled" }, { id: "sub_c", status: "past_due" }, { id: "sub_d", status: "incomplete_expired" }, { id: "sub_e", status: "trialing" }, { id: "sub_f", status: "incomplete" }]));
    const sessions = vi.fn(() => list([{ id: "cs_9", client_reference_id: ref("u1"), subscription: { id: "sub_other_customer", status: "active" } }, { id: "cs_8", client_reference_id: ref("u1"), subscription: "sub_a" }]));
    const stripe = { subscriptions: { list: subs }, checkout: { sessions: { list: sessions } } } as never;
    expect(await liveSubscriptionIds(stripe, { userId: "u1", customer: "cus_1" }, SECRET)).toEqual(["sub_a", "sub_c", "sub_e", "sub_f", "sub_other_customer"]);   // and one paid under a second customer
    expect(subs).toHaveBeenCalledWith({ customer: "cus_1", status: "all", limit: 100 }, { timeout: 8_000, maxNetworkRetries: 1 });
    expect(sessions).toHaveBeenCalledTimes(1);
  });
  it("no customer yet (just paid, webhook not landed): the subscription of a paid page signed for this user, and nobody else's", async () => {
    const retrieve = vi.fn(async (id: string) => ({ id, status: id === "sub_gone" ? "canceled" : "trialing" }));
    const stripe = { subscriptions: { retrieve }, checkout: { sessions: { list: () => list([
      { id: "cs_1", client_reference_id: ref("u1"), subscription: "sub_mine" },
      { id: "cs_2", client_reference_id: ref("u2"), subscription: "sub_theirs" },
      { id: "cs_3", client_reference_id: "u1_9999999999999_" + "0".repeat(64), subscription: "sub_forged" },
      { id: "cs_4", client_reference_id: ref("u1"), subscription: "sub_gone" },
      { id: "cs_5", client_reference_id: ref("u1"), subscription: null },
      { id: "cs_6", client_reference_id: ref("u1"), subscription: { id: "sub_whole", status: "active" } },
    ]) } } } as never;
    expect(await liveSubscriptionIds(stripe, { userId: "u1" }, SECRET)).toEqual(["sub_mine", "sub_whole"]);
    expect(retrieve.mock.calls.map((c) => c[0])).toEqual(["sub_mine", "sub_gone"]);
  });
  it("a customer Stripe no longer has is 'none there', and the paid pages are still looked at", async () => {
    const gone = Object.assign(new Error("No such customer"), { code: "resource_missing" });
    const stripe = { subscriptions: { list: () => ({ autoPagingToArray: async () => { throw gone; } }) }, checkout: { sessions: { list: () => list([{ id: "cs_1", client_reference_id: ref("u1"), subscription: { id: "sub_x", status: "active" } }]) } } } as never;
    expect(await liveSubscriptionIds(stripe, { userId: "u1", customer: "cus_gone" }, SECRET)).toEqual(["sub_x"]);
  });
  it("a paid page's subscription that Stripe no longer has leaves the others found", async () => {
    const gone = Object.assign(new Error("No such subscription"), { code: "resource_missing" });
    const stripe = { subscriptions: { list: () => list([{ id: "sub_a", status: "active" }]), retrieve: async () => { throw gone; } }, checkout: { sessions: { list: () => list([{ id: "cs_1", client_reference_id: ref("u1"), subscription: "sub_gone" }]) } } } as never;
    expect(await liveSubscriptionIds(stripe, { userId: "u1", customer: "cus_1" }, SECRET)).toEqual(["sub_a"]);
  });
  it("Stripe failing is not 'nothing to cancel': it throws", async () => {
    const stripe = { subscriptions: { list: () => ({ autoPagingToArray: async () => { throw new Error("down"); } }) } } as never;
    await expect(liveSubscriptionIds(stripe, { userId: "u1", customer: "cus_1" }, SECRET)).rejects.toThrow("down");
  });
});
