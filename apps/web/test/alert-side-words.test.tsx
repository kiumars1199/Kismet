// @vitest-environment jsdom
// Dec 30: under "Gold price ...: $3518 or below" the form's two sides read "Above $3518" and "Not Above $3518", and a draw's "Tie" and "Not Tie".
// They read as on the bet's own page.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const none: never[] = [];
let id = "", bet: unknown = null;
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => none, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams({ market: id, side: "1" }), usePathname: () => "/alerts" }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), fetchMarket: async () => ({ market: bet }) }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };
const { AlertsView } = await import("@/components/alerts/AlertsView");
afterEach(cleanup);

const side = (side_index: 0 | 1, outcome: string) => ({ side_index, outcome, ask: 0.5, mid: 0.5, fee: 0, roi_pct: 0 });
it.each([
  ["kalshi:KXGOLDD-26DEC3117-T3518", "Gold price on Dec 31, 2026 at 5:00 PM EST?", "Above $3518", ["Above $3,518", "$3,518 or below"]],
  ["kalshi:KXLALIGAGAME-27JAN02RVCATM-TIE", "Vallecano vs Atletico", "Tie", ["A draw", "Not a draw"]],
  ["6417673", "Colts vs Texans", "Colts", ["Colts", "Not Colts"]],   // Polymarket's own names stay
])("%s: the two sides in plain words", async (market, question, outcome, said) => {
  id = market;
  const sides = [side(0, outcome), side(1, `Not ${outcome}`)];
  bet = { id, question, event: question, sides, best: sides[0], closes_at: 2_000_000_000, tags: [], category: "crypto" };
  render(<AlertsView />);
  const group = await screen.findByRole("radiogroup", { name: "Side", hidden: true });
  await vi.waitFor(() => expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual(said));
});
