// @vitest-environment jsdom
// Dec 26: a Kalshi bet's page kept the price it opened with, however long it stayed open, and did not say it was old.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Market } from "@/lib/types";

const fetchMarket = vi.fn();
vi.mock("@/lib/api", () => ({ fetchMarket: (...a: unknown[]) => fetchMarket(...a) }));
vi.mock("@/components/market/KalshiDetail", () => ({ KalshiBetView: ({ m, sideIndex, nowS, openS }: { m: Market; sideIndex: 0 | 1; nowS: number; openS?: number }) => {
  const s = m.sides[sideIndex]!;
  return <p data-testid="v">{s.xvenue ? `${s.ask} age ${nowS - s.xvenue.at}` : "no price"} open {openS}</p>;
} }));
const { KalshiBetLive, LOOK_MS } = await import("@/components/market/KalshiBetLive");
const { IDLE_MS } = await import("@/lib/online");

const NOW = 1_798_243_200;
const bet = (ask: number | null, at: number, id = "kalshi:A") => ({ id, sides: [0, 1].map((i) => ({ side_index: i, ask: ask ?? 1, ...(ask === null ? {} : { xvenue: { at } }) })) }) as unknown as Market;
const text = () => screen.getByTestId("v").textContent;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const see = (v: "hidden" | "visible") => act(async () => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
const answers = (f: (unix: number) => Market) => fetchMarket.mockImplementation(async () => ({ market: f(Math.floor(Date.now() / 1000)) }));

beforeEach(async () => { vi.useFakeTimers(); vi.setSystemTime(NOW * 1000); fetchMarket.mockReset(); await see("visible"); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const open = (m = bet(0.6, NOW), openS = 3600) => render(<KalshiBetLive m={m} sideIndex={0} nowS={NOW} openS={openS} />);

describe("the price on an open bet page", () => {
  it("opens with the server's price and asks nothing yet; then follows Kalshi", async () => {
    answers((t) => bet(0.63, t));
    open();
    expect(text()).toBe("0.6 age 0 open 3600");
    expect(fetchMarket).not.toHaveBeenCalled();
    await pass(LOOK_MS);
    expect(fetchMarket).toHaveBeenCalledTimes(1);
    expect(text()).toBe("0.63 age 0 open 3580");
  });
  it("back from Kalshi's app: asked at once, and never while hidden", async () => {
    answers((t) => bet(0.7, t));
    open();
    await see("hidden");
    await pass(5 * 60_000);
    expect(fetchMarket).not.toHaveBeenCalled();
    await see("visible");
    expect(fetchMarket).toHaveBeenCalledTimes(1);
    expect(text()).toBe("0.7 age 0 open 3300");
  });
  it("no answer: the price stays and its age counts on", async () => {
    fetchMarket.mockRejectedValue(new Error("HTTP 503"));
    open();
    await pass(3 * LOOK_MS);
    expect(text()).toBe(`0.6 age ${(3 * LOOK_MS) / 1000} open 3540`);
  });
  it("Kalshi didn't answer the server: an older crawled price never replaces the newer one on screen", async () => {
    answers(() => bet(0.5, NOW - 900));
    open();
    await pass(LOOK_MS);
    expect(text()).toBe("0.6 age 20 open 3580");
  });
  it("nobody selling any more is shown, an older price does not undo it, and a new price does", async () => {
    answers(() => bet(null, 0));
    open();
    await pass(LOOK_MS);
    expect(text()).toContain("no price");
    answers(() => bet(0.5, NOW - 900));
    await pass(LOOK_MS);
    expect(text()).toContain("no price");
    answers((t) => bet(0.55, t));
    await pass(LOOK_MS);
    expect(text()).toContain("0.55");
  });
  it("left alone it stops asking, says its age, and a touch starts it again", async () => {
    answers((t) => bet(0.6, t));
    open(undefined, 90_000);
    await pass(IDLE_MS + LOOK_MS);
    const n = fetchMarket.mock.calls.length;
    await pass(5 * 60_000);
    expect(fetchMarket).toHaveBeenCalledTimes(n);
    expect(Number(/age (\d+)/.exec(text()!)![1])).toBeGreaterThanOrEqual(300);
    await act(async () => { window.dispatchEvent(new Event("pointerdown")); await vi.advanceTimersByTimeAsync(0); });
    expect(fetchMarket).toHaveBeenCalledTimes(n + 1);
    expect(text()).toContain("age 0");
  });
  it("the other side, or another bet, brings its own prices", async () => {
    answers((t) => bet(0.63, t));
    const { rerender } = open();
    await pass(LOOK_MS);
    rerender(<KalshiBetLive m={bet(0.2, NOW + 25, "kalshi:B")} sideIndex={0} nowS={NOW + 25} openS={50} />);
    expect(text()).toBe("0.2 age 0 open 50");
  });
});
