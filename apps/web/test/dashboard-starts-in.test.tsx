// @vitest-environment jsdom
// Dec 28: a dashboard's "most likely" box said a Kalshi game "closes in 3h" when 3 hours is when it starts: Kalshi keeps taking bets while a game is
// played. Today, My list and the bet's own page say "starts in".
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelBody } from "@/components/dashboards/panels";
import { parse } from "@/lib/filters/url";
import { getRepo } from "@/lib/repo";
import type { DashboardPanel } from "@/lib/repo/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboards" }));
const soon = Math.floor(Date.now() / 1000) + 3 * 3600 + 600;
const row = (ticker: string, category: string, starts_at: number | null) => {
  const side = { side_index: 0, outcome: "Boston", ask: 0.72, win_prob: 0.7, xvenue: { at: soon } };
  return { side, market: { id: `kalshi:${ticker}`, question: "Lakers at Celtics", event: "Lakers at Celtics", category, niche: "nba", tags: [], tokens: [], sides: [side, side], best: side, closes_at: soon, starts_at } };
};
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    rows: [row("KXNBAGAME-A", "sports", soon), row("KXHIGHNY-B", "weather", null)], total: 2, page: 1, page_size: 6, pages: 1,
  }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("a game says when it starts; a bet that isn't a game says when it closes", async () => {
  const p = await getRepo().presets.insert({ name: "Most likely", query: parse("view=flags") } as never);
  render(<PanelBody panel={{ id: "p1", kind: "preset_table", preset_id: p.id, title: null, query: null } as unknown as DashboardPanel} />);
  const [game, weather] = await screen.findAllByRole("link");
  expect(game!.textContent).toContain("starts in 3h");
  expect(game!.textContent).not.toContain("closes");
  expect(weather!.textContent).toContain("closes in 3h");
});
