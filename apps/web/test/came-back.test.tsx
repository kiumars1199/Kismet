// @vitest-environment jsdom
// Dec 25: a phone keeps Kismet open in the background for hours, and coming back showed the old bets until the page was reloaded.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AWAY_MS, useCameBack } from "@/lib/online";

let hidden = false, online = true;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); hidden = false; online = true;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const see = (h: boolean) => act(() => { hidden = h; document.dispatchEvent(new Event("visibilitychange")); });
const away = (ms: number) => { see(true); vi.setSystemTime(Date.now() + ms); see(false); };

it("a quick look at another app asks for nothing; ten minutes away does, once", () => {
  const fn = vi.fn();
  renderHook(() => useCameBack(fn));
  away(AWAY_MS - 1);
  expect(fn).not.toHaveBeenCalled();
  away(AWAY_MS);
  expect(fn).toHaveBeenCalledTimes(1);
  see(false);   // a second event for the same return
  expect(fn).toHaveBeenCalledTimes(1);
});

it("no connection yet on waking: it waits for it, and asks once", () => {
  const fn = vi.fn();
  renderHook(() => useCameBack(fn));
  online = false;
  away(AWAY_MS);
  away(AWAY_MS);
  expect(fn).not.toHaveBeenCalled();
  online = true;
  act(() => { window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("online")); });
  expect(fn).toHaveBeenCalledTimes(1);
});

it("a page that was left behind asks for nothing", () => {
  const fn = vi.fn();
  const { unmount } = renderHook(() => useCameBack(fn));
  unmount();
  away(AWAY_MS);
  expect(fn).not.toHaveBeenCalled();
});
