// @vitest-environment jsdom
// Dec 25: one lost request, and the parlays for a payout range never showed, or the parlay's Kalshi price was gone for the whole visit.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
import { AGAIN_MS, RETRY_MS } from "@/lib/ask";
import type { Leg } from "@/lib/combos";
import type { FilterState } from "@/lib/filters/state";

beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const leg = (n: number) => ({ market_id: `m${n}`, side_index: 0, question: `Team ${n} to win`, outcome: "Yes", event_id: `e${n}`, event: `Game ${n}`, url: "https://kalshi.com", kalshi_ticker: `T${n}`, ask: 0.5, fee: 0.01, q: 0.5, q_low: 0.5, v: 2 }) as unknown as Leg;

it("parlays for a payout range: a lost request is asked again", async () => {
  const { Parlays } = await import("@/components/screener/Parlays");
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(() => (++n === 1 ? new Promise<Response>(() => {}) : Promise.resolve(Response.json({ locked: true, parlays: [] })))));
  render(<Parlays state={{ pays_min: 2, pays_max: 3 } as FilterState} />);
  await pass(AGAIN_MS + 50);
  expect(screen.queryByTestId("parlays-locked")).not.toBeNull();
});
it("the parlay's Kalshi price: no answer is not a no, the next parlay opened asks again", async () => {
  const { Body } = await import("@/components/combo/ComboTray");
  let dead = true;
  vi.stubGlobal("fetch", vi.fn((u: string) => (u !== "/api/combos/kalshi" ? Promise.resolve(new Response("{}", { status: 404 })) : dead ? Promise.reject(new TypeError("Load failed")) : Promise.resolve(Response.json({ enabled: true })))));
  const tray = <Body id="t" legs={[leg(1), leg(2)]} onRemove={() => {}} onClear={() => {}} />;
  const first = render(tray);
  await pass(RETRY_MS + 100);
  expect(screen.queryByRole("button", { name: "Check Kalshi parlay price" })).toBeNull();
  first.unmount(); dead = false;
  render(tray);
  await pass(100);
  expect(screen.queryByRole("button", { name: "Check Kalshi parlay price" })).not.toBeNull();
});
