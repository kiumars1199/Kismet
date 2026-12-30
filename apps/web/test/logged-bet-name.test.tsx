// @vitest-environment jsdom
// Dec 30: "Log this bet" said "Logged $10 on Yes at 63%", and a built parlay listed "Yes · Will the Lakers win on 2026-12-30?".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { FilterState } from "@/lib/filters/state";
import type { Market } from "@/lib/types";

vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => [], useProfile: () => ({ numbers_mode: "simple", bankroll_usd: 1000, kelly_fraction: 0.25, default_stake_usd: 10 }) }));
vi.mock("@/lib/repo", () => ({ getRepo: () => ({ journal: { insert: async () => ({}) } }) }));
vi.mock("@/components/market/drawer", () => ({ drawerHref: () => "/m/1", useOpenDrawer: () => ({ open: () => {} }) }));
const { DrawerExtras } = await import("@/components/market/DrawerExtras");
const { Parlays } = await import("@/components/screener/Parlays");
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const question = "Will Crystal Palace FC win on 2026-12-30?", event = "Coventry City FC vs. Crystal Palace FC";

it("a logged bet is named in plain words", async () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  const side = { side_index: 0, outcome: "Yes", ask: 0.63, fee: 0, win_prob: 0.8, win_prob_low: 0.7, roi_pct: 1 };
  render(<DrawerExtras market={{ id: "1", question, event, category: "sports", niche: "soccer", market_type: "moneyline", tokens: ["t", "u"], sides: [side, side], best: side } as unknown as Market} side={0} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Log this bet" })); });
  expect(screen.getByText(/^Logged/).textContent).toContain("Logged $10 on Crystal Palace to beat Coventry City at 63%.");
});

it("a built parlay's bets too", async () => {
  const leg = (id: string) => ({ market_id: id, side_index: 0, outcome: "Yes", question, event, event_id: id, niche: "soccer", ask: 0.6, fee: 0, q: 0.7, q_low: 0.65, value: false });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ parlays: [{ legs: 2, pays: 2.7, price: 0.36, q: 0.5, q_low: 0.42, items: [leg("1"), leg("2")] }] })));
  render(<Parlays state={{ pays_min: 2, pays_max: 3 } as FilterState} />);
  expect((await screen.findAllByRole("link")).map((a) => a.querySelector(".line-clamp-3")!.textContent)).toEqual(["Crystal Palace to beat Coventry City", "Crystal Palace to beat Coventry City"]);
});
