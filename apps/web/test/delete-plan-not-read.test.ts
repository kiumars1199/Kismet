// Dec 26: "Delete account" reads the plan first, to cancel the subscription before the account goes. A failed read was taken as "no plan":
// the account was deleted, the subscription was not canceled, and the card kept being charged.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ read: { data: null as unknown, error: null as null | { message: string } }, canceled: [] as string[], deleted: [] as string[],
  live: [] as string[], listFails: false, listMissing: false, cancelFails: "" as string, deleteFails: false, asked: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => h.read }) }) }),
    auth: { admin: { deleteUser: async (id: string) => { if (h.deleteFails) return { error: { message: "db down" } }; h.deleted.push(id); return { error: null }; } } },
  }),
}));
vi.mock("@/lib/billing/stripe", () => ({
  stripeClient: () => ({ subscriptions: { cancel: async (id: string) => { if (id === h.cancelFails) throw new Error("stripe down"); h.canceled.push(id); } } }),
  liveSubscriptionIds: async (_s: unknown, who: unknown) => { h.asked.push(who); if (h.listMissing) throw Object.assign(new Error("No such customer"), { code: "resource_missing" }); if (h.listFails) throw new Error("stripe down"); return h.live; },
}));
const { deleteAccount } = await import("@/lib/auth/delete");
beforeEach(() => { h.read = { data: null, error: null }; h.canceled = []; h.deleted = []; h.live = []; h.listFails = false; h.listMissing = false; h.cancelFails = ""; h.deleteFails = false; h.asked = []; vi.spyOn(console, "error").mockImplementation(() => {}); });

it("the plan can't be read: nothing is deleted, and it says so", async () => {
  h.read = { data: null, error: { message: "connection reset" } };
  expect(await deleteAccount("u1")).toEqual({ ok: false, status: 502, error: "Couldn't check your plan. Nothing was deleted. Try again." });
  expect(await deleteAccount("u1", false)).toEqual({ ok: false, status: 502, error: "Couldn't check the plan. Nothing was deleted. Try again." });
  expect(h.deleted).toEqual([]);
  expect(h.canceled).toEqual([]);
});
it("a paying account: the subscription is canceled first, then the account goes, as before", async () => {
  h.read = { data: { stripe_subscription_id: "sub_1", status: "active" }, error: null };
  expect((await deleteAccount("u1")).ok).toBe(true);
  expect(h.canceled).toEqual(["sub_1"]);
  expect(h.deleted).toEqual(["u1"]);
});
it("no plan on file: deleted with nothing to cancel, as before", async () => {
  expect((await deleteAccount("u1")).ok).toBe(true);
  expect(h.canceled).toEqual([]);
  expect(h.deleted).toEqual(["u1"]);
});

// Jan 1: the row names one subscription, and only once Stripe's webhook has landed. Stripe is asked what the account really has.
it("deleted right after paying, before the row knows: the subscription Stripe has is canceled", async () => {
  h.live = ["sub_new"];
  expect((await deleteAccount("u1")).ok).toBe(true);
  expect(h.canceled).toEqual(["sub_new"]);
  expect(h.deleted).toEqual(["u1"]);
  expect(h.asked).toEqual([{ userId: "u1", customer: undefined }]);
});
it("an account holding two: both are canceled, each once", async () => {
  h.read = { data: { stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", status: "active" }, error: null };
  h.live = ["sub_1", "sub_2"];
  expect((await deleteAccount("u1")).ok).toBe(true);
  expect(h.canceled).toEqual(["sub_1", "sub_2"]);
  expect(h.asked).toEqual([{ userId: "u1", customer: "cus_1" }]);
});
it("Stripe can't be asked: nothing is canceled, nothing is deleted, and it says so", async () => {
  h.read = { data: { stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", status: "active" }, error: null };
  h.listFails = true;
  expect(await deleteAccount("u1")).toEqual({ ok: false, status: 502, error: "Couldn't check your plan with Stripe. Nothing was deleted. Try again." });
  expect(h.canceled).toEqual([]);
  expect(h.deleted).toEqual([]);
});
it("the second of two can't be canceled: the account stays, and the message does not say nothing happened", async () => {
  h.live = ["sub_1", "sub_2"]; h.cancelFails = "sub_2";
  expect(await deleteAccount("u1")).toEqual({ ok: false, status: 502, error: "Couldn't cancel all of your subscriptions. The account was not deleted. Try again." });
  expect(h.deleted).toEqual([]);
});
it("canceled, then the account could not be deleted: says the subscription is canceled", async () => {
  h.live = ["sub_1"]; h.deleteFails = true;
  expect(await deleteAccount("u1")).toEqual({ ok: false, status: 502, error: "Your subscription was canceled, but the account wasn't deleted. Try again." });
  h.live = [];
  expect(await deleteAccount("u1")).toEqual({ ok: false, status: 502, error: "Couldn't delete the account. Try again." });
});
it("a customer Stripe no longer has: nothing to find there, so the account can still be deleted", async () => {
  h.read = { data: { stripe_subscription_id: "sub_1", stripe_customer_id: "cus_gone", status: "active" }, error: null };
  h.listMissing = true;
  expect((await deleteAccount("u1")).ok).toBe(true);
  expect(h.canceled).toEqual(["sub_1"]);
  expect(h.deleted).toEqual(["u1"]);
});
