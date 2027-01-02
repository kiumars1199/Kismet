// @vitest-environment jsdom
// Dec 23: a new alert made in the moment before /api/me answered was saved as Free's: no email and no phone, for good.
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ me: null as { tier: string } | null }));
vi.mock("@/lib/me", async (orig) => ({ ...(await orig<object>()), currentMe: () => h.me }));
vi.mock("@/lib/repo", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
import { emailNow } from "@/components/alerts/AlertsView";

afterEach(() => { h.me = null; delete document.body.dataset.tier; });

describe("where a new alert goes", () => {
  it("before the plan is known, it is the plan the server put on the page", () => {
    document.body.dataset.tier = "premium";
    expect(emailNow()).toBe(true);
    document.body.dataset.tier = "free";
    expect(emailNow()).toBe(false);
    delete document.body.dataset.tier;
    expect(emailNow()).toBe(false);
  });
  it("once known, the plan itself decides", () => {
    document.body.dataset.tier = "premium";
    h.me = { tier: "free" };
    expect(emailNow()).toBe(false);
    h.me = { tier: "pro" };
    expect(emailNow()).toBe(true);
  });
});
