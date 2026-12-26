// Dec 26: "Manage billing" reads the account's Stripe customer first. A failed read was taken as "there is none": a paying customer who
// wanted to cancel or change their card was told "No billing account yet".
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ read: { data: null as unknown, error: null as null | { message: string } }, opened: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  sameOrigin: () => true,
  getUser: async () => ({ id: "u1", email: "a@example.com" }),
  supabaseServer: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => h.read }) }) }) }),
}));
vi.mock("@/lib/billing/stripe", () => ({
  stripeClient: () => ({ billingPortal: { sessions: { create: async (p: unknown) => { h.opened.push(p); return { url: "https://billing.stripe.com/s" }; } } } }),
}));
vi.mock("@/lib/site", () => ({ site: { stripe: { portal_url: "" } } }));
const { POST } = await import("@/app/api/stripe/portal/route");
const open = () => POST(new Request("http://t/api/stripe/portal", { method: "POST", headers: { origin: "http://t" } }));
beforeEach(() => { h.read = { data: null, error: null }; h.opened = []; vi.unstubAllEnvs(); vi.spyOn(console, "error").mockImplementation(() => {}); });

it("the read failed: 'try again', not 'no billing account'", async () => {
  h.read = { data: null, error: { message: "connection reset" } };
  const res = await open();
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ error: "Couldn't open billing. Try again." });
  expect(h.opened).toEqual([]);
});
it("the read failed and there is one billing page for everyone: that page still opens", async () => {
  vi.stubEnv("STRIPE_PORTAL_URL", "https://billing.stripe.com/p/login/x");
  h.read = { data: null, error: { message: "connection reset" } };
  expect(await (await open()).json()).toEqual({ url: "https://billing.stripe.com/p/login/x" });
});
it("read, and there is a customer: their billing page opens, as before", async () => {
  h.read = { data: { stripe_customer_id: "cus_1" }, error: null };
  expect(await (await open()).json()).toEqual({ url: "https://billing.stripe.com/s" });
  expect(h.opened).toEqual([{ customer: "cus_1", return_url: "http://t/account" }]);
});
it("read, and there is none: 'No billing account yet', as before", async () => {
  const res = await open();
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "No billing account yet" });
});
