// @vitest-environment jsdom
// Dec 28: the empty "My bets" box on a dashboard sent people to a "Log this bet" button "in any market". A Kalshi bet has none: its button says
// "I placed this", as the empty My bets page tells them.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PanelBody } from "@/components/dashboards/panels";
import type { DashboardPanel } from "@/lib/repo/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboards" }));
afterEach(cleanup);

it("names the button that is on the bets", async () => {
  render(<PanelBody panel={{ id: "p1", kind: "journal_summary", preset_id: null, title: null, query: null } as unknown as DashboardPanel} />);
  const text = (await screen.findByText(/^No bets yet\./)).textContent!;
  expect(text).toContain("“I placed this”");
  expect(text).not.toContain("Log this bet");
});
