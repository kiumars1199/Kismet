// @vitest-environment jsdom
// Dec 29: "Select all" and Remove emptied My list on one tap, notes included, with no question and no way back.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const saved = (n: number, note: string | null) => ({ id: `w${n}`, market_id: `kalshi:T${n}`, side_index: 0, note, target_price: null, created_at: "2026-12-26T00:00:00Z",
  snapshot: { question: `Bet ${n}`, outcome: "Yes", ask: 0.6, roi_pct: 0, saved_side: 0, closes_at: 4e9 } });
let items = [saved(1, null), saved(2, "Star is out")];
let rules: object[] = [];
const remove = vi.fn(async (_id: string) => {});
vi.mock("next/navigation", () => ({ usePathname: () => "/watchlist", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: (c: string) => (c === "watchlist" ? items : c === "alert_rules" ? rules : []), usePicked: (c: string, pick: (rows: unknown[]) => unknown) => pick(c === "watchlist" ? items : c === "alert_rules" ? rules : []), useProfile: () => ({ favorite_topics: [], default_stake_usd: 10 }), useStoreState: () => "ready" }));
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ({ can: () => true, canBeta: () => true, quota: () => 1000, known: true, tier: "pro" }) }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), fetchRow: async () => { throw new Error("HTTP 503"); } }));
vi.mock("@/lib/repo", async (real) => ({ ...(await real<object>()), getRepo: () => ({ watchlist: { remove } }) }));
const { MyList } = await import("./MyList");
const asked = vi.fn((_text?: string) => false);

beforeEach(() => { vi.stubGlobal("confirm", asked); items = [saved(1, null), saved(2, "Star is out")]; rules = []; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const tap = (el: HTMLElement) => act(async () => { fireEvent.click(el); });

it("Select all, then Remove: asks, and No keeps every bet", async () => {
  render(<MyList />);
  await tap(screen.getByLabelText("Select all"));
  await tap(screen.getByRole("button", { name: "Remove 2" }));
  expect(asked).toHaveBeenLastCalledWith("Remove these 2 bets from My list, with their notes?");
  expect(remove).not.toHaveBeenCalled();
  asked.mockReturnValueOnce(true);
  await tap(screen.getByRole("button", { name: "Remove 2" }));
  expect(remove.mock.calls.map(([id]) => id).sort()).toEqual(["w1", "w2"]);
});

it("a price alert outlives the saved bet, so the question says so", async () => {
  rules = [{ id: "r1", kind: "market_price", market_id: "kalshi:T1", side_index: 0, threshold: 0.5, enabled: true, channels: [] }];
  items = [saved(1, null)];
  render(<MyList />);
  await tap(screen.getByLabelText("Select all"));
  await tap(screen.getByRole("button", { name: "Remove 1" }));
  expect(asked).toHaveBeenLastCalledWith("Remove this bet from My list? Its price alert stays on until you turn it off in Alerts.");
});

it("the star asks only when the bet has a note to lose", async () => {
  render(<MyList />);
  const star = (n: number) => document.querySelector<HTMLElement>(`[data-market-id="kalshi:T${n}"] [data-watch]`)!;
  await tap(star(2));
  expect(asked).toHaveBeenCalledTimes(1);
  expect(remove).not.toHaveBeenCalled();
  await tap(star(1));
  expect(asked).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith("w1");
});
