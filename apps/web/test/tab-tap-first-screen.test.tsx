// @vitest-environment jsdom
// Dec 31: a tap on a payout or a sport drew all fifty cards twice before anything showed, up to 0.42 s on a slow phone.
import { act, cleanup, render } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultState } from "@/lib/filters/state";

const base = { ...defaultState(), pays_min: 1.5, pays_max: 3, topics: ["sports.nba"] };
const rows = (of: string) => Array.from({ length: 20 }, (_, i) => { const side = { side_index: 0, outcome: "Yes", ask: 0.5 }; return { market: { id: `${of}${i}`, question: "Q", category: "sports", niche: "nba", tags: [], sides: [side], best: side }, side }; });
const page = (of: string) => ({ rows: rows(of), total: 20, scanned_at: 1, honest: true });
const now = vi.hoisted(() => ({ sc: {} as Record<string, unknown>, go: (() => {}) as (x: Record<string, unknown>) => void, cards: 0 }));

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/screener/useScreener", async (real) => {
  const { useState } = await import("react");
  return { ...(await real<object>()), useMeta: () => null, useScreener: () => { const [s, go] = useState(now.sc); now.go = go; return { ...s, more: [], moreGroups: [], set: () => {}, reset() {}, facets: undefined }; } };
});
vi.mock("@/components/screener/PolymarketRow", async (real) => ({ ...(await real<object>()), PolymarketRowView: () => { now.cards++; return <b data-testid="one" />; } }));
vi.mock("@/components/screener/FilterPanel", () => ({ FilterPanel: () => null }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
const { BestBets } = await import("@/components/screener/BestBets");

beforeEach(() => { vi.stubGlobal("scrollY", 0); HTMLDialogElement.prototype.showModal ??= () => {}; });
afterEach(cleanup);

const at = { pays: { ...base }, other: { ...base, pays_min: 3, pays_max: 10 } };
async function go(tap: boolean) {
  now.sc = { state: at.pays, data: page("a") };
  const seen: number[] = [];
  const ui = render(<Profiler id="p" onRender={() => { seen.push(document.querySelectorAll('[data-testid="one"]').length); }}><BestBets /></Profiler>);
  await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
  expect(seen.at(-1)).toBe(20);
  if (tap) await act(async () => { (ui.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") !== "true") as HTMLElement).click(); });
  seen.length = 0; now.cards = 0;
  await act(async () => now.go({ state: at.other, data: undefined, loading: true }));
  expect(now.cards).toBe(0);   // the old cards only dim
  await act(async () => now.go({ state: at.other, data: page("b") }));
  return seen;
}

it("a tap: the first screen of cards, then the rest", async () => {
  const seen = await go(true);
  expect(seen).toContain(6);
  expect(seen.at(-1)).toBe(20);
});
it("Back, or a tap far down the page: never a short list, which would lose the place", async () => {
  expect(new Set(await go(false))).toEqual(new Set([20]));
  cleanup(); vi.stubGlobal("scrollY", 2000);
  expect(new Set(await go(true))).toEqual(new Set([20]));
});
