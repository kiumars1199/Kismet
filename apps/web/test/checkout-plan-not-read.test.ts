// Dec 26: checkout reads the account's plan first (one subscription per account, one free trial). A failed read was taken as "no plan":
// a paying account got a second subscription's payment page, and a used trial got another 7 free days.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ read: { data: null as unknown, error: null as null | { message: string } }, links: 0, sessions: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/abuse", () => ({ guard: async () => null }));
vi.mock("@/lib/auth/server", () => ({
  sameOrigin: () => true,
  getUser: async () => ({ id: "u1", email: "a@example.com" }),
  supabaseServer: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => h.read }) }) }) }),
}));
let mode: "links" | "api" = "api";
vi.mock("@/lib/billing/stripe", () => ({
  PRICE_KEYS: ["pro_monthly"], ALREADY_PAYING: "You already have a plan.",
  alreadyPaying: (s: { status?: string; stripe_subscription_id?: string } | null) => !!s?.stripe_subscription_id && s.status === "active",
  billingMode: () => mode, clientRef: () => "ref", priceId: () => "price_1",
  paymentLinkUrl: () => { h.links++; return "https://buy.stripe.com/x"; },
  closeOtherCheckouts: async () => ({ closed: 0, keepOpen: true }),
  stripeClient: () => ({ checkout: { sessions: { create: async (p: unknown) => { h.sessions.push(p); return { id: "cs_1", url: "https://checkout.stripe.com/y" }; } } } }),
}));
const { POST } = await import("@/app/api/stripe/checkout/route");
const start = () => POST(new Request("http://t/api/stripe/checkout", { method: "POST", body: JSON.stringify({ price: "pro_monthly" }), headers: { "content-type": "application/json", origin: "http://t" } }));
beforeEach(() => { h.read = { data: null, error: null }; h.links = 0; h.sessions = []; mode = "api"; vi.spyOn(console, "error").mockImplementation(() => {}); });

it.each(["api", "links"] as const)("the plan can't be read (%s): no payment page, and it says to try again", async (m) => {
  mode = m;
  h.read = { data: null, error: { message: "connection reset" } };
  const res = await start();
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ error: "Couldn't start checkout. Try again." });
  expect(h.sessions).toEqual([]);
  expect(h.links).toBe(0);
});
it("the plan is read and there is none: checkout starts with the free trial, as before", async () => {
  const res = await start();
  expect(await res.json()).toEqual({ url: "https://checkout.stripe.com/y" });
  expect((h.sessions[0] as { subscription_data: { trial_period_days?: number } }).subscription_data.trial_period_days).toBe(7);
});
it("the plan is read and the trial was used: no second trial, as before", async () => {
  h.read = { data: { trialed_at: "2026-12-01T00:00:00Z", stripe_customer_id: "cus_1", status: "canceled", stripe_subscription_id: "sub_1" }, error: null };
  await start();
  expect((h.sessions[0] as { subscription_data: { trial_period_days?: number } }).subscription_data.trial_period_days).toBeUndefined();
});
it("the plan is read and it is paying: refused, as before", async () => {
  h.read = { data: { status: "active", stripe_subscription_id: "sub_1" }, error: null };
  expect((await start()).status).toBe(409);
  expect(h.sessions).toEqual([]);
});
