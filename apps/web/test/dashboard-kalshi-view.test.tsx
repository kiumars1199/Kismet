// @vitest-environment jsdom
// Dec 27: a dashboard box for a view saved from All bets with "Kalshi" picked always said "Nothing matches this view right now", and its count
// was 0: Kalshi's bets come beside the rows (`kalshi`), and the box read the rows. It shows what that page shows.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelBody } from "@/components/dashboards/panels";
import { parse } from "@/lib/filters/url";
import { getRepo } from "@/lib/repo";
import type { DashboardPanel } from "@/lib/repo/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboards" }));
const row = (ticker: string, ask: number | null, has_page: boolean) => ({
  ticker, title: "Lakers at Celtics", subtitle: "Boston", topic: "sports.nba", price_cents: ask, yes_bid_cents: null, volume: 100, ask_cents: ask,
  closes_at: 4_000_000_000, starts_at: null, url: `https://kalshi.com/markets/${ticker}`, venue: "kalshi", ...(has_page ? { has_page } : {}),
});
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify({
    rows: [], total: 0, page: 1, page_size: 6, pages: 1,
    kalshi: String(url).includes("cw=") ? { total: 3, rows: [] } : { total: 41, rows: [row("KXNBAGAME-A", 72, true), row("KXNBAGAME-B", null, false)] },
  }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const panel = async (kind: string) => {
  const p = await getRepo().presets.insert({ name: "Lakers on Kalshi", query: parse("ven=kalshi&q=lakers") } as never);
  return { id: "p1", kind, preset_id: p.id, title: null, query: null } as unknown as DashboardPanel;
};

it("lists the Kalshi bets with their price and payout, and how many match", async () => {
  render(<PanelBody panel={await panel("preset_table")} />);
  const [open, plain] = await screen.findAllByRole("link");
  expect(open!.textContent).toMatch(/^Lakers at Celtics: Boston to win72% chance · pays 1\.36x/);
  expect(open!.getAttribute("href")).toContain(encodeURIComponent("kalshi:KXNBAGAME-A"));
  expect(plain!.textContent).toContain("No price yet");
  expect(plain!.getAttribute("href")).toBe("https://kalshi.com/markets/KXNBAGAME-B");
  expect(document.body.textContent).toContain("41 matching");
});

it("counts them", async () => {
  render(<PanelBody panel={await panel("kpi")} />);
  await screen.findByText("41");
  expect(document.body.textContent).toBe("Bets41Closing in 6 h3");
});
