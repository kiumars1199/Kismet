// Audit, Dec 12: /status counted only Polymarket ("0 bets", "Venue: Polymarket") while Kalshi is the main venue.
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
vi.mock("@/lib/telemetry", () => ({ track: () => {} }));

const render = async (el: ReactElement) => {
  const { prerender } = await import("react-dom/static");
  const { prelude } = await prerender(el);
  return new Response(prelude).text();
};

describe("/status with Kalshi on", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("counts the Kalshi bets and names both venues", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.resetModules();
    const { default: Page } = await import("@/app/status/page");
    const out = await render((await Page()) as ReactElement);
    expect(out.replace(/<!-- -->/g, "")).toContain("Venue: Kalshi and Polymarket");
    const m = /data-testid="status-kalshi"[\s\S]*?<dd[^>]*>([^<]+)<\/dd>/.exec(out);
    expect(m?.[1]).toMatch(/^[\d,.]+K?$/);
    expect(Number(m![1]!.replace(/[,K]/g, ""))).toBeGreaterThan(0);
  });
  it("switch off: the page reads as before", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "false");
    vi.resetModules();
    const { default: Page } = await import("@/app/status/page");
    const out = await render((await Page()) as ReactElement);
    expect(out).not.toContain("status-kalshi");
    expect(out.replace(/<!-- -->/g, "")).toContain("Venue: Polymarket public");
  });
});
