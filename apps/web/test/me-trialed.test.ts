// The plan buttons say "Get Pro" instead of "Start trial" for an account that already had its trial (checkout gives no second one).
// That comes from the subscriptions row the Stripe webhook writes (trialed_at), through the one rule every reader shares (meOf).
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const { meOf } = await import("@/lib/auth/server");

const user = { id: "u1", email: "a@example.com", verified: true };

describe("meOf: trialed", () => {
  it("true once the row has a trial start, whatever the plan is now", () => {
    expect(meOf(user, { tier: "free", status: "canceled", trialed_at: "2026-12-01T00:00:00Z" }).trialed).toBe(true);
    expect(meOf(user, { tier: "pro", status: "trialing", trialed_at: "2026-12-20T00:00:00Z" }).trialed).toBe(true);
  });
  it("false with no row, or a row that never had a trial", () => {
    expect(meOf(user, null).trialed).toBe(false);
    expect(meOf(user, { tier: "free", trialed_at: null }).trialed).toBe(false);
    expect(meOf(user, { tier: "free" }).trialed).toBe(false);
  });
});
