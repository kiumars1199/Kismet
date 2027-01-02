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
    expect(out.replace(/<!-- -->/g, "")).toContain("Prices come straight from Kalshi and Polymarket.");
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
    expect(out.replace(/<!-- -->/g, "")).toContain("Prices come straight from Polymarket.");
  });
});

// Dec 23: the first visitor after a quiet spell waited about 4 s for the recount. The last known counts show at once, never with an old scan time.
describe("/status with an old shared summary", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("@/lib/data/shared-page"); vi.doUnmock("@/lib/data/store"); vi.resetModules(); });
  it("shows the last known counts at once and says it is checking; the new scan's line follows", async () => {
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.resetModules();
    let slow = false;
    vi.doMock("@/lib/data/store", async (orig) => {
      const real = await orig<typeof import("@/lib/data/store")>();
      return { ...real, getStoreFor: async (t: Parameters<typeof real.getStoreFor>[0]) => { if (slow) await new Promise((r) => setTimeout(r, 300)); return real.getStoreFor(t); } };   // a fresh server loading the bet data
    });
    vi.doMock("@/lib/data/shared-page", async (orig) => ({
      ...(await orig<typeof import("@/lib/data/shared-page")>()),
      sharedFlag: async (name: string, compute: () => Promise<unknown>) => {
        const v = await compute();
        slow = true;
        if (!name.startsWith("status:")) return v;
        const { d } = v as { d: Record<string, unknown> };
        return { at: Date.now() - 3_600_000, d: { ...d, scanned_at: 1_600_000_000, events: 4321 } };   // an hour-old summary, its counts told apart by 4,321
      },
    }));
    const { default: Page } = await import("@/app/status/page");
    const { renderToString } = await import("react-dom/server");
    const el = (await Page()) as ReactElement;
    const plain = (h: string) => h.replace(/<!-- -->/g, "");
    const first = plain(renderToString(el));   // what a browser gets before the recount is done
    const rest = plain(await render(el));   // the whole page
    expect(first).toContain("Checking the last scan…");
    expect(first).toContain("4,321");
    expect(first).not.toMatch(/Data may be stale|Data is current|2020/);   // no freshness claim and no old scan time
    expect(rest).toMatch(/Data may be stale|Data is current|Last scan/);
    expect(rest).not.toContain("Checking");
    expect(rest).not.toContain("4,321");
  });
});
