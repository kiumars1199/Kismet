// /about counters and preview cards: Kalshi's with the switch on (the Free sample, like the landing), today's Polymarket ones with it off
// or when no Kalshi data is loaded (app/about/page.tsx, lib/aboutKalshi.ts).
import type { ReactElement } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";

vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  authEnabled: () => true,
  getUser: async () => null,
  getMe: async () => ({ user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, beta: false }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, getAll: () => [] }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, prefetch() {} }), usePathname: () => "/about", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/market/BetCard", () => ({
  BetCard: ({ r }: { r: ApiRow }) => createElement("article", { "data-row": "", "data-venue": "polymarket", "data-market-id": r.market.id }, r.market.question),
}));
vi.mock("@/components/pricing/Plans", async (orig) => ({
  ...(await orig<typeof import("@/components/pricing/Plans")>()),
  Plans: () => createElement("div", { "data-plans": "" }),
}));

const render = async () => {
  const { default: Page } = await import("@/app/about/page");
  return renderToStaticMarkup((await Page()) as ReactElement);
};
const counters = (h: string) => [...h.matchAll(/<dt[^>]*>([^<]*)<\/dt><dd[^>]*>([^<]*)<\/dd>/g)].map((m) => [m[1], m[2]]);

describe("/about source switch", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("switch off: Polymarket counters and cards, no Kalshi row", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "false");
    const h = await render();
    expect(h).not.toContain('data-kalshi="1"');
    expect(h).not.toMatch(/Kalshi markets checked|open Kalshi bets listed|Bet on Kalshi/);
    expect(h).toContain("markets checked");
    expect(h).toContain('data-venue="polymarket"');
  });

  it("switch on: Kalshi counters (truthfully labelled) and Kalshi preview cards, no href, disclaimer-free of banned words", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    const h = await render();
    const c = counters(h);
    expect(c[0]![0]).toBe("Kalshi markets checked");
    expect(c[1]![0]).toBe("open Kalshi bets listed");
    expect(Number(c[0]![1]!.replace(/,/g, ""))).toBeGreaterThan(0);
    const cards = h.match(/data-kalshi="1"/g) ?? [];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThanOrEqual(3);
    expect(h).not.toContain('data-venue="polymarket"');
    expect(h).not.toContain('data-testid="kalshi-open"');   // no href: the cards are not links
    expect(h).toMatch(/\d+\.\d\dx/);
    expect(h).not.toMatch(/\bedge\b|best bet\b|\bvalue bet/i);
  });

  it("switch on but no Kalshi data: today's Polymarket counters and cards", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.resetModules();
    vi.doMock("@/lib/data/kalshi-home", async (orig) => ({ ...(await orig<typeof import("@/lib/data/kalshi-home")>()), getKalshiHomeStore: async () => undefined }));
    const h = await render();
    vi.doUnmock("@/lib/data/kalshi-home");
    expect(h).not.toContain('data-kalshi="1"');
    expect(h).not.toMatch(/Kalshi markets checked|open Kalshi bets listed/);
    expect(h).toContain('data-venue="polymarket"');
  });
});
