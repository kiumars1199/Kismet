// @vitest-environment jsdom
// Jan 2: the dashboard's "Latest alerts" box sent an alert about a bet typed in by hand, or a parlay, to a bet's page that doesn't exist. The bell opens My bets.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PanelBody } from "@/components/dashboards/panels";
import { opensPage } from "@/components/market/drawer";
import { getRepo } from "@/lib/repo";
import type { DashboardPanel } from "@/lib/repo/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboards" }));
afterEach(cleanup);

it("each alert in the box opens where the bell opens it", async () => {
  const at = (n: number) => `2027-01-01T0${n}:00:00Z`;
  for (const [n, market_id] of ["0xabc", "kalshi:KXA-1", "combo-1", "own-1", "weekly"].entries())
    await getRepo().alert_events.insert({ rule_id: `r${n}`, dedupe_key: `k${n}`, market_id, side_index: 1, fired_at: at(n), payload: { title: market_id }, delivered: [], read_at: null } as never);
  render(<PanelBody panel={{ id: "p", kind: "alerts_inbox", preset_id: null, title: null, query: null } as unknown as DashboardPanel} />);
  const hrefs = Object.fromEntries((await screen.findAllByRole("link")).map((a) => [a.firstElementChild!.textContent, a.getAttribute("href")]));
  expect(hrefs).toEqual({ weekly: "/bets", "own-1": "/bets", "combo-1": "/bets", "kalshi:KXA-1": "/m/kalshi%3AKXA-1?side=1", "0xabc": "/dashboards?m=0xabc&side=1" });
});

it("only a page of its own opens at its top; a drawer leaves the list where it is", () => {
  expect(["/m/kalshi%3AKXA-1?side=1", "/bets", "/dashboards?m=0xabc", "?m=0xabc", "/watchlist?m=0xabc"].map(opensPage)).toEqual([true, true, false, false, false]);
});
