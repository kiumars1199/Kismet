// @vitest-environment jsdom
// Dec 27: every try to load the account failed (no signal for half a minute). The signal came back, and My bets still said it could not load them
// until someone tapped Try again, or reloaded the page.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const got = { me: { auth: true, user: null }, repo: null };
let online = true;
Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
afterEach(() => { cleanup(); online = true; });

async function boot(loadAccount: () => Promise<unknown>) {
  vi.resetModules();
  vi.doMock("@/lib/repo", async (real) => ({ ...(await real<object>()), DEMO_MODE: false }));
  vi.doMock("@/lib/repo/boot", () => ({ loadAccount, openAccount: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Load failed"))));
  const { AuthBoot } = await import("@/components/auth/AuthBoot");
  const { storeState } = await import("@/lib/repo");
  return { storeState, ...render(<AuthBoot />) };
}

it.each([["the signal comes back", window, "online"], ["someone comes back to the page", document, "visibilitychange"]] as const)("loads the account again when %s", async (_, target, event) => {
  const load = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(got);
  const { storeState } = await boot(load);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  await new Promise((r) => setTimeout(r));
  online = false;
  target.dispatchEvent(new Event(event));
  expect(load).toHaveBeenCalledTimes(1);   // still no signal: it keeps waiting
  online = true;
  target.dispatchEvent(new Event(event));
  target.dispatchEvent(new Event(event));
  expect(load).toHaveBeenCalledTimes(2);   // once, not once for each event
  await waitFor(() => expect(storeState()).toBe("ready"));
  target.dispatchEvent(new Event(event));
  expect(load).toHaveBeenCalledTimes(2);   // loaded: nothing left to wait for
});

it("a page that was left does not ask again", async () => {
  const load = vi.fn().mockResolvedValue(null);
  const { unmount } = await boot(load);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  await new Promise((r) => setTimeout(r));
  unmount();
  window.dispatchEvent(new Event("online"));
  expect(load).toHaveBeenCalledTimes(1);
});
