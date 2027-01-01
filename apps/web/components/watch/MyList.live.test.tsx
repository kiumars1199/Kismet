// @vitest-environment jsdom
// Dec 26: the prices on My list stay Kalshi's while the page is open, and straight after coming back to it.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Market } from "@/lib/types";

const asked: string[] = [];
let answer: (id: string) => Promise<Market>;
const T = 1_798_250_000, id = "kalshi:KXNBAGAME-26DEC27SACDEN-DEN";
const items = [{ id: "w1", market_id: id, side_index: 0, note: null, target_price: null, created_at: "2026-12-26T00:00:00Z", snapshot: { question: "Sacramento at Denver", outcome: "Denver", ask: 0.6, roi_pct: 0, saved_side: 0, closes_at: T + 86_400 } }];
vi.mock("next/navigation", () => ({ usePathname: () => "/watchlist", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: (c: string) => (c === "watchlist" ? items : []), usePicked: (c: string, pick: (rows: unknown[]) => unknown) => pick(c === "watchlist" ? items : []), useProfile: () => ({ favorite_topics: [], default_stake_usd: 10 }), useStoreState: () => ({ ready: true, status: "ready" }) }));
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ({ can: () => true, canBeta: () => true, quota: () => 1000, known: true, tier: "pro" }) }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), fetchRow: (x: string) => { asked.push(x); return answer(x); } }));
const { MyList, LIST_LOOK_MS } = await import("./MyList");

const market = (ask: number, at: number) => {
  const side = (i: 0 | 1, a: number) => ({ side_index: i, outcome: i ? "Sacramento" : "Denver", ask: a, mid: a, fee: 0.07 * a * (1 - a), win_prob: a, win_prob_low: a, edge: 0, edge_low: 0, roi_pct: 0, xvenue: { venue: "kalshi", ticker: "T", ask: a, at } });
  return { id, question: "Sacramento at Denver", event_id: "e", event: "", url: "https://kalshi.com/markets/x", category: "sports", niche: "nba", tags: [], closes_at: T + 86_400, sides: [side(0, ask), side(1, 1 - ask)], best: side(0, ask) } as unknown as Market;
};
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const text = () => document.querySelector(`[data-market-id="${id}"]`)!.textContent!;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T * 1000); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

it("follows the price every minute and at once on coming back; an older or failed answer changes nothing", async () => {
  answer = async () => market(0.66, T);
  render(<MyList />);
  await pass(0);
  expect(text()).toContain("66%");
  expect(text()).toContain("1.48x");

  answer = async () => market(0.7, T + 60);
  await pass(LIST_LOOK_MS);
  expect(text()).toContain("70%");

  answer = async () => market(0.5, T - 600);   // Kalshi did not answer our server: the last crawl's price
  await pass(LIST_LOOK_MS);
  expect(text()).toContain("70%");
  answer = async () => { throw new Error("HTTP 503"); };
  await pass(LIST_LOOK_MS);
  expect(text()).toContain("70%");
  expect(screen.queryByText("Couldn't load")).toBeNull();

  // one seller at 70%, buyers at 20%: no chance, and it says why, as the bet's own page does (Jan 1)
  answer = async () => { const m = market(0.7, T + 300); m.sides[1]!.ask = 0.8; return m; };
  await pass(LIST_LOOK_MS);
  expect(text()).not.toContain("Chance to win");
  expect(text()).toContain("Buyers offer 20% and sellers ask 70%");
  expect(text()).toContain("Kalshi price70%");

  const n = asked.length, seen = vi.spyOn(document, "visibilityState", "get");
  seen.mockReturnValue("hidden"); document.dispatchEvent(new Event("visibilitychange"));
  await pass(30_000);
  answer = async () => market(0.75, T + 400);
  seen.mockReturnValue("visible");
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
  expect(asked.length).toBe(n + 1);
  expect(text()).toContain("75%");
});
