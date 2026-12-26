// Dec 25: nothing on the server stopped a second subscription. A Pricing page left open from before someone paid still opened a checkout, and
// the same plan opened in two tabs made two payment pages that could both be paid.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sub: null as Record<string, unknown> | null, created: [] as { params: Record<string, unknown>; key: string }[], fail: [] as number[] }));
vi.mock("@/lib/auth/server", () => ({
  sameOrigin: () => true, getUser: async () => ({ id: "u1", email: "a@x.test" }),
  supabaseServer: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.sub }) }) }) }) }),
}));
vi.mock("@/lib/abuse", () => ({ guard: async () => null }));
vi.mock("@/lib/billing/stripe", async (orig) => {
  const real = await orig<typeof import("@/lib/billing/stripe")>();
  return { ...real, billingMode: () => "checkout", priceId: (k: string) => `price_${k}`, stripeClient: () => ({ checkout: { sessions: { create: async (params: Record<string, unknown>, o: { idempotencyKey: string }) => {
    h.created.push({ params, key: o.idempotencyKey });
    const bad = h.fail.shift();
    if (bad) throw Object.assign(new Error("stripe"), { statusCode: bad });
    return { url: `https://stripe.test/${o.idempotencyKey}` };
  } } } }) };
});
const { POST } = await import("@/app/api/stripe/checkout/route");
const open = (price = "pro_monthly") => POST(new Request("https://k.test/api/stripe/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ price }) }));
beforeEach(() => { h.sub = null; h.created = []; h.fail = []; vi.stubEnv("STRIPE_WEBHOOK_SECRET", "s"); vi.useFakeTimers({ now: Date.parse("2026-12-25T10:20:00Z") }); });

it.each(["trialing", "active", "past_due"])("someone whose plan is %s gets no second checkout", async (status) => {
  h.sub = { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status, trialed_at: null };
  const res = await open();
  expect(res.status).toBe(409);
  expect((await res.json()).error).toMatch(/already have a plan. To change or cancel it/);
  expect(h.created).toEqual([]);
});

it.each([null, { stripe_customer_id: null, stripe_subscription_id: null, status: null, trialed_at: null }, { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "canceled", trialed_at: "2026-11-01" }])("no plan, or one that ended: checkout opens (%#)", async (sub) => {
  h.sub = sub;
  expect((await open()).status).toBe(200);
  expect(h.created).toHaveLength(1);
});

it("the same plan in two tabs is one payment page; Stripe needs the very same request for that", async () => {
  await open();
  vi.setSystemTime(Date.parse("2026-12-25T10:41:07Z"));
  await open();
  expect(h.created[1]).toEqual(h.created[0]);
});

it("another plan, a trial used since, or a plan bought and ended since gets its own page", async () => {
  await open();
  await open("premium_yearly");
  h.sub = { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "canceled", trialed_at: "2026-12-25" };
  await open();
  h.sub = { ...h.sub, stripe_subscription_id: "sub_2" };
  await open();
  expect(new Set(h.created.map((c) => c.key)).size).toBe(4);
});

it("Stripe has a bad moment: one more try with its own key, as Stripe repeats a failed answer for the same one", async () => {
  h.fail = [500];
  expect((await open()).status).toBe(200);
  expect(h.created).toHaveLength(2);
  expect(h.created[1]!.key).not.toBe(h.created[0]!.key);
  h.created = []; h.fail = [500, 500];
  expect((await open()).status).toBe(502);
  expect(h.created).toHaveLength(2);
});

it("a request Stripe refuses, or one still running in the other tab, is not sent again under another key", async () => {
  for (const s of [400, 409]) { h.created = []; h.fail = [s]; expect((await open()).status).toBe(502); expect(h.created).toHaveLength(1); }
});
