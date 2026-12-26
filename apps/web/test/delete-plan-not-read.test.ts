// Dec 26: "Delete account" reads the plan first, to cancel the subscription before the account goes. A failed read was taken as "no plan":
// the account was deleted, the subscription was not canceled, and the card kept being charged.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ read: { data: null as unknown, error: null as null | { message: string } }, canceled: [] as string[], deleted: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => h.read }) }) }),
    auth: { admin: { deleteUser: async (id: string) => { h.deleted.push(id); return { error: null }; } } },
  }),
}));
vi.mock("@/lib/billing/stripe", () => ({ stripeClient: () => ({ subscriptions: { cancel: async (id: string) => { h.canceled.push(id); } } }) }));
const { deleteAccount } = await import("@/lib/auth/delete");
beforeEach(() => { h.read = { data: null, error: null }; h.canceled = []; h.deleted = []; vi.spyOn(console, "error").mockImplementation(() => {}); });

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
