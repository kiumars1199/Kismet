// @vitest-environment jsdom
// Dec 26: "Gold price: Above 3000" had "Above 3000" under it again. A game's side ("Denver") is not in its title in those words: it stays.
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const saved = (n: number, question: string, outcome: string) => ({ id: `w${n}`, market_id: `kalshi:T${n}`, side_index: 0, note: null, target_price: null, created_at: "2026-12-26T00:00:00Z",
  snapshot: { question, outcome, ask: 0.6, roi_pct: 0, saved_side: 0, closes_at: 1 } });   // closed long ago: no live numbers
const items = [saved(1, "Gold price", "Above 3000"), saved(2, "Sacramento at Denver", "Denver"), saved(3, "Top US Netflix Show this week?", "Emily in Paris: Season 6")];
vi.mock("next/navigation", () => ({ usePathname: () => "/watchlist", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: (c: string) => (c === "watchlist" ? items : []), usePicked: (c: string, pick: (rows: unknown[]) => unknown) => pick(c === "watchlist" ? items : []), useProfile: () => ({ favorite_topics: [], default_stake_usd: 10 }), useStoreState: () => ({ ready: true, status: "ready" }) }));
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ({ can: () => true, canBeta: () => true, quota: () => 1000, known: true, tier: "pro" }) }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), fetchRow: async () => { throw new Error("HTTP 503"); } }));
const { MyList } = await import("./MyList");

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("a saved bet's side is written once", () => {
  render(<MyList />);
  const text = (n: number) => document.querySelector(`[data-market-id="kalshi:T${n}"]`)!.textContent!;
  expect(text(1).match(/Above 3000/g)).toHaveLength(1);
  expect(text(3).match(/Emily in Paris/g)).toHaveLength(1);
  expect(text(2)).toContain("Denver to beat Sacramento");
  expect(text(2).match(/Denver/g)).toHaveLength(2);
});
