// @vitest-environment jsdom
// Dec 30: "Add to parlay" on a Kalshi bet's page adds to the parlay being built when you have the builder; anyone else gets the checker, as before.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { kalshiBetMarket } from "@/lib/data/kalshi-home";

let allowed = true;
vi.mock("@/lib/entitlements", async (real) => ({ ...(await real<object>()), useEntitlements: () => ({ canBeta: () => allowed, known: true, can: () => true, quota: () => null, tier: "premium" }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {}, prefetch() {} }), useSearchParams: () => new URLSearchParams() }));
const { KalshiDetail } = await import("@/components/market/KalshiDetail");
const { useCombo } = await import("@/components/combo/useCombo");
const { legPaysText } = await import("@/lib/parlay");

const T = Math.floor(Date.now() / 1000), START = T + 86_400;
const m = kalshiBetMarket([`KXNBAGAME-${"26DEC31LALHOU"}-LAL`, "Los Angeles Lakers vs Houston", "Los Angeles Lakers", "sports.nba", "KXNBAGAME", 59, 60, 60, 500, START + 9000, START] as never, new Map(), T)!;
afterEach(() => { cleanup(); useCombo.setState({ legs: [], open: false }); });

it("with the builder: the bet joins the parlay, paying what its page says, and a second tap takes it out", () => {
  allowed = true;
  render(<KalshiDetail m={m} sideIndex={0} nowS={T} openS={START - T} />);
  fireEvent.click(screen.getByRole("button", { name: "Add to parlay" }));
  const { legs } = useCombo.getState();
  expect(legs).toHaveLength(1);
  expect(legs[0]).toMatchObject({ market_id: m.id, side_index: 0 });
  expect(screen.getByTestId("kalshi-detail").querySelector("[data-slot=pays]")!.textContent).toBe(legPaysText(legs[0]!));
  fireEvent.click(screen.getByRole("button", { name: "In parlay ✓" }));
  expect(useCombo.getState().legs).toHaveLength(0);
});
it("without it: the checker, with this bet in it", () => {
  allowed = false;
  render(<KalshiDetail m={m} sideIndex={0} nowS={T} openS={START - T} />);
  expect(screen.getByRole("link", { name: "Add to parlay" }).getAttribute("href")).toBe(`/check/combo?m=${encodeURIComponent(m.id)}&side=0`);
});
