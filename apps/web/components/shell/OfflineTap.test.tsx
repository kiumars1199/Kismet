// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OFFLINE_TAP, OfflineTap, opens } from "./OfflineTap";

let online = true;
Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
afterEach(() => { cleanup(); vi.useRealTimers(); online = true; });

function page() {
  const tapped = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());   // stands for the app's own link handler
  render(<><a href="https://example.com/elsewhere" onClick={tapped}><span>Pricing</span></a><a href="#faq" onClick={tapped}>FAQ</a><OfflineTap /></>);
  return tapped;
}

it("online: taps are left alone and nothing is said", () => {
  const tapped = page();
  fireEvent.click(screen.getByText("Pricing"));
  expect(tapped).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("offline-tap")).toBeNull();
});

it("offline: the tap opens nothing and says why; the line goes after 6 s", () => {
  vi.useFakeTimers();
  const tapped = page();
  online = false;
  expect(fireEvent.click(screen.getByText("Pricing")), "the browser's own navigation is stopped").toBe(false);
  expect(tapped).not.toHaveBeenCalled();
  expect(screen.getByTestId("offline-tap").textContent).toBe(OFFLINE_TAP);
  act(() => { vi.advanceTimersByTime(6_100); });
  expect(screen.queryByTestId("offline-tap")).toBeNull();
});

it("offline: the same link tapped again goes through (the phone can be wrong); a mark on this page always does", () => {
  const tapped = page();
  online = false;
  fireEvent.click(screen.getByText("FAQ"));
  expect(tapped).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("offline-tap")).toBeNull();
  fireEvent.click(screen.getByText("Pricing"));
  expect(tapped).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Pricing"));
  expect(tapped).toHaveBeenCalledTimes(2);
});

it("back online: the line goes at once", () => {
  page();
  online = false;
  fireEvent.click(screen.getByText("Pricing"));
  expect(screen.getByTestId("offline-tap")).toBeTruthy();
  online = true;
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(screen.queryByTestId("offline-tap")).toBeNull();
});

it.each([
  ['<a href="/pricing">', true], ['<a href="https://kalshi.com/x">', true], ['<a href="/?view=all">', true],
  ['<a href="#faq">', false], ['<a href="/api/export" download>', false], ['<a href="mailto:help@example.com">', false], ['<a href="tel:1800">', false],
])("%s is held offline: %s", (html, want) => {
  const d = document.createElement("div");
  d.innerHTML = html + "x</a>";
  expect(opens(d.querySelector("a")!) !== null).toBe(want);
});

it("offline: a form the browser sends itself is held, and says why; one the page sends for itself is left to it", () => {
  const sent = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
  render(<><form action="/api/auth/signout" method="post" onSubmit={sent}><button>Sign out</button></form><form onSubmit={sent}><button>Save</button></form><OfflineTap /></>);
  online = false;
  fireEvent.submit(screen.getByText("Save").closest("form")!);
  expect(sent).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("offline-tap")).toBeNull();
  expect(fireEvent.submit(screen.getByText("Sign out").closest("form")!), "not sent").toBe(false);
  expect(sent).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("offline-tap").textContent).toBe(OFFLINE_TAP);
  fireEvent.submit(screen.getByText("Sign out").closest("form")!);   // again: let it try
  expect(sent).toHaveBeenCalledTimes(2);
});

it("online: forms are left alone", () => {
  const sent = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
  render(<><form action="/api/auth/signout" method="post" onSubmit={sent}><button>Sign out</button></form><OfflineTap /></>);
  fireEvent.submit(screen.getByText("Sign out").closest("form")!);
  expect(sent).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("offline-tap")).toBeNull();
});
