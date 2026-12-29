// @vitest-environment jsdom
// Dec 29: "On for this device" is said only when the server has this device under this account.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PushToggle } from "@/components/alerts/PushToggle";
import { hasPhoneAlerts } from "@/lib/notify";

let answer: () => Response;
beforeEach(() => {
  const sub = { endpoint: "https://web.push.apple.com/abc" };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("fetch", vi.fn(async (_: string, i?: RequestInit) => (i?.method === "PUT" ? answer() : Response.json({ publicKey: "BKey" }))));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("this account's device: on", async () => {
  answer = () => Response.json({ on: true });
  render(<PushToggle />);
  expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
});
it("subscribed for another account: it can be turned on", async () => {
  answer = () => Response.json({ on: false });
  render(<PushToggle />);
  expect(await screen.findByRole("button", { name: "Turn on alerts here" })).toBeTruthy();
  expect(screen.queryByText(/On for this device/)).toBeNull();
});
it("no answer from the server is not a no", async () => {
  answer = () => Response.json({ error: "x" }, { status: 503 });
  render(<PushToggle />);
  expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
});
it("an open tab leaves an alert to the phone's own only when the phone's own comes", async () => {
  answer = () => Response.json({ on: true });
  expect(await hasPhoneAlerts()).toBe(true);
  answer = () => Response.json({ on: false });
  expect(await hasPhoneAlerts()).toBe(false);
});
