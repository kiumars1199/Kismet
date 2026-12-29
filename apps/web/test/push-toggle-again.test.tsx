// @vitest-environment jsdom
// Dec 29: the card follows the phone's own settings when someone comes back from them, and a "Turn off" that failed is still on.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PushToggle, STILL_ON } from "@/components/alerts/PushToggle";

let permission: string, sub: { endpoint: string; unsubscribe: () => Promise<boolean> } | null, offline: boolean;
beforeEach(() => {
  permission = "granted"; offline = false; sub = { endpoint: "https://web.push.apple.com/abc", unsubscribe: async () => { sub = null; return true; } };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { get permission() { return permission; } });
  vi.stubGlobal("fetch", vi.fn(async (_: string, i?: RequestInit) => {
    if (offline) throw new TypeError("Load failed");
    return Response.json(i?.method === "PUT" ? { on: true } : { publicKey: "BKey" });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const comeBack = () => act(async () => { document.dispatchEvent(new Event("visibilitychange")); });

it("allowed in the settings: the button is there on coming back", async () => {
  permission = "denied"; sub = null;
  render(<PushToggle />);
  expect(await screen.findByText(/Notifications are blocked/)).toBeTruthy();
  await comeBack();
  expect(screen.getByText(/Notifications are blocked/)).toBeTruthy();
  permission = "default";
  await comeBack();
  expect(await screen.findByRole("button", { name: "Turn on alerts here" })).toBeTruthy();
});
it("blocked in the settings: it no longer says on", async () => {
  render(<PushToggle />);
  await screen.findByRole("button", { name: "Turn off" });
  permission = "denied";
  await comeBack();
  expect(await screen.findByText(/Notifications are blocked/)).toBeTruthy();
});
it("Turn off with no connection: still on, and said so; then it works", async () => {
  render(<PushToggle />);
  const off = await screen.findByRole("button", { name: "Turn off" });
  offline = true;
  fireEvent.click(off);
  expect(await screen.findByText(STILL_ON)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Turn on alerts here" })).toBeNull();
  offline = false;
  fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
  expect(await screen.findByRole("button", { name: "Turn on alerts here" })).toBeTruthy();
});
