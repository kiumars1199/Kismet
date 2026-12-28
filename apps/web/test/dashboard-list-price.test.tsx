// @vitest-environment jsdom
// Dec 27: the dashboard's "My list" box showed each bet's price from the day it was saved, with nothing saying so.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PanelBody } from "@/components/dashboards/panels";
import { getRepo } from "@/lib/repo";
import type { DashboardPanel } from "@/lib/repo/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboards" }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const FAR = 4_000_000_000;
const side = (i: 0 | 1, ask: number, on: boolean) => ({ side_index: i, outcome: i ? "Not Boston" : "Boston", ask, ...(on ? { xvenue: { venue: "kalshi", ticker: "T", ask, at: 1 } } : {}) });
const market = (id: string, yes: number, no: number, on = true) => { const sides = [side(0, yes, on), side(1, no, on)]; return { id, closes_at: FAR, sides, best: sides[0] }; };
const save = (market_id: string, side_index: 0 | 1, ask: number, closes_at = FAR) => getRepo().watchlist.insert({
  market_id, side_index, note: null, target_price: null,
  snapshot: { ask, win_prob: ask, edge: 0, roi_pct: 0, question: market_id, outcome: side_index ? "Not Boston" : "Boston", closes_at, saved_side: side_index },
} as never);

it("shows each saved bet's price now, on the side saved; the old one says it is old", async () => {
  let answer = (_: Response) => {};
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((ok) => { answer = ok; })));
  await save("kalshi:A", 1, 0.4); await save("kalshi:GONE", 0, 0.61); await save("kalshi:NOBODY", 0, 0.7); await save("kalshi:OVER", 0, 0.8, 1_000); await save("kalshi:BEGUN", 0, 0.6, 2_000);
  render(<PanelBody panel={{ id: "p", kind: "watchlist", preset_id: null, title: null, query: null } as unknown as DashboardPanel} />);
  const shown = async () => Object.fromEntries((await screen.findAllByRole("link")).map((a) => [/kalshi%3A(\w+)/.exec(a.getAttribute("href")!)![1], a.lastElementChild!.textContent]));
  expect(await shown()).toEqual({ A: "was 40%", GONE: "was 61%", NOBODY: "was 70%", OVER: "Closed", BEGUN: "Closed" });
  await act(async () => {
    answer(new Response(JSON.stringify({ markets: { "kalshi:A": market("kalshi:A", 0.5, 0.525), "kalshi:GONE": null, "kalshi:NOBODY": market("kalshi:NOBODY", 1, 1, false), "kalshi:OVER": null, "kalshi:BEGUN": { ...market("kalshi:BEGUN", 0.6, 0.45, false), closes_at: 2_000, starts_at: 2_000, category: "sports" } } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(await shown()).toEqual({ A: "52.5%", GONE: "was 61%", NOBODY: "—", OVER: "Closed", BEGUN: "Started" });   // a game being played (Dec 28)
});
