// @vitest-environment jsdom
// Dec 23: after a game started, its page kept the pre-game chance as a "gap" and the Bet button until the next scan.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketResponse } from "@/lib/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }), usePathname: () => "/m/x", useSearchParams: () => new URLSearchParams(),
}));
const { MarketDetail } = await import("@/components/market/MarketDetail");
const { getStore } = await import("@/lib/data/store");
const { marketBody } = await import("@/lib/data/respond");
const store = await getStore();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const flag = (sports: boolean) => store.flags.find((f) => (f.category === "sports") === sports)!;
const body = (sports: boolean, open_s: number): MarketResponse => ({ ...marketBody(store, flag(sports), "premium"), open_s });

describe("a bet whose time has passed", () => {
  let root: Root, box: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
    window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
  });
  afterEach(() => { act(() => root.unmount()); box.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });
  const show = (b: MarketResponse) => act(async () => root.render(createElement(MarketDetail, { id: b.market.id, initial: b })));
  const gone = () => {
    expect(box.querySelector('[data-testid="bet-bar"]')).toBeNull();
    expect(box.querySelector('[data-testid="ice-hero"]')).toBeNull();
    expect(box.textContent).not.toMatch(/That is the gap|Good value|Great value|If it wins/);
  };

  it("a started game says so, with no chance, value or bet button", async () => {
    await show(body(true, -60));
    expect(box.textContent).toContain("This game has started. Kismet lists bets before the game only.");
    gone();
  });
  it("any other bet says it has closed", async () => {
    await show(body(false, 0));
    expect(box.textContent).toContain("This bet has closed.");
    expect(box.textContent).not.toContain("game has started");
    gone();
  });
  it("a page left open changes over at kick-off", async () => {
    await show(body(true, 90));
    expect(box.querySelector('[data-testid="bet-bar"]')).not.toBeNull();
    await act(async () => { vi.advanceTimersByTime(89_000); });
    expect(box.querySelector('[data-testid="bet-over"]')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(2_000); });
    expect(box.querySelector('[data-testid="bet-over"]')).not.toBeNull();
    gone();
  });
});
