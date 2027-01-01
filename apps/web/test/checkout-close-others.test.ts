// One payment page per account (Jan 1): a page left open stayed payable for a day. Pro opened and left, Premium bought in another tab,
// then the Pro page paid too, and the account held two subscriptions. Opening a payment page closes the account's other unpaid ones.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { clientRef, closeOtherCheckouts } from "@/lib/billing/stripe";

const SECRET = "whsec_test";
const ME = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
type S = { id: string; client_reference_id: string | null };

function fake(sessions: S[], opts: { listFails?: boolean; expireFails?: string } = {}) {
  const expired: string[] = [];
  const asked: unknown[] = [];
  const stripe = { checkout: { sessions: {
    list: (params: unknown) => { asked.push(params); return { autoPagingToArray: async () => { if (opts.listFails) throw new Error("down"); return sessions; } }; },
    expire: async (id: string) => { if (id === opts.expireFails) throw new Error("already paid"); expired.push(id); return { id }; },
  } } };
  return { stripe: stripe as never, expired, asked };
}

describe("closeOtherCheckouts", () => {
  const mine = (id: string): S => ({ id, client_reference_id: clientRef(ME, Date.now(), SECRET) });
  it("closes this account's other open pages and keeps the one just handed out", async () => {
    const f = fake([mine("cs_old1"), mine("cs_keep"), mine("cs_old2")]);
    expect(await closeOtherCheckouts(f.stripe, { userId: ME }, "cs_keep", SECRET)).toEqual({ closed: 2, keepOpen: true });
    expect(f.expired).toEqual(["cs_old1", "cs_old2"]);
  });
  it("never touches another account's page, an unsigned one or one with an edited reference", async () => {
    const edited = clientRef(OTHER, Date.now(), SECRET)!.replace(OTHER, ME);
    const f = fake([{ id: "cs_theirs", client_reference_id: clientRef(OTHER, Date.now(), SECRET) }, { id: "cs_none", client_reference_id: null },
      { id: "cs_raw", client_reference_id: ME }, { id: "cs_edited", client_reference_id: edited }]);
    expect(await closeOtherCheckouts(f.stripe, { userId: ME }, "cs_keep", SECRET)).toEqual({ closed: 0, keepOpen: false });
    expect(f.expired).toEqual([]);
  });
  it("asks Stripe for the customer's open pages when there is a customer, else for the last day's open pages", async () => {
    const a = fake([]); await closeOtherCheckouts(a.stripe, { userId: ME, customer: "cus_1" }, "cs_keep", SECRET);
    expect(a.asked[0]).toEqual({ status: "open", limit: 100, customer: "cus_1" });
    const b = fake([]); await closeOtherCheckouts(b.stripe, { userId: ME, customer: null }, "cs_keep", SECRET);
    const q = b.asked[0] as { status: string; created: { gte: number }; customer?: string };
    expect(q.status).toBe("open");
    expect(q.customer).toBeUndefined();
    expect(Math.abs(q.created.gte - (Math.floor(Date.now() / 1000) - 86_400))).toBeLessThan(5);
  });
  it("a failure never stops the checkout: the list failing closes nothing, one page failing still closes the rest", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {}), warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await closeOtherCheckouts(fake([mine("cs_a")], { listFails: true }).stripe, { userId: ME }, "cs_keep", SECRET)).toEqual({ closed: 0, keepOpen: true });
    const f = fake([mine("cs_a"), mine("cs_b")], { expireFails: "cs_a" });
    expect((await closeOtherCheckouts(f.stripe, { userId: ME }, "cs_keep", SECRET)).closed).toBe(1);
    expect(f.expired).toEqual(["cs_b"]);
    err.mockRestore(); warn.mockRestore();
  });
  it("says when the page to keep is not among Stripe's open ones (a repeated request answered with a page closed since)", async () => {
    const mineToo = (id: string): S => ({ id, client_reference_id: clientRef(ME, Date.now(), SECRET) });
    expect((await closeOtherCheckouts(fake([mineToo("cs_other")]).stripe, { userId: ME }, "cs_keep", SECRET)).keepOpen).toBe(false);
    expect((await closeOtherCheckouts(fake([mineToo("cs_keep")]).stripe, { userId: ME }, "cs_keep", SECRET)).keepOpen).toBe(true);
    // a scan that filled up may simply not have reached it: not taken as closed
    expect((await closeOtherCheckouts(fake([mineToo("cs_x"), mineToo("cs_y")]).stripe, { userId: ME }, "cs_keep", SECRET, 2)).keepOpen).toBe(true);
  });
});

describe("the checkout route", () => {
  const src = readFileSync(path.resolve(__dirname, "../app/api/stripe/checkout/route.ts"), "utf8");
  it("closes the others only after the new page exists, and replaces a page that came back already closed", () => {
    const made = src.indexOf("await create(idempotencyKey)"), closed = src.indexOf("await closeOtherCheckouts("), sent = src.indexOf("Response.json({ url: session.url })");
    expect(made).toBeGreaterThan(-1);
    expect(closed).toBeGreaterThan(made);
    expect(sent).toBeGreaterThan(closed);
    expect(src).toContain("if (!keepOpen) session = await create(randomUUID());");
    expect(src.slice(closed, closed + 140)).toContain("session.id");
  });
});
