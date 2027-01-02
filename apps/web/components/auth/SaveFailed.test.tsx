// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SupabaseRepo } from "@/lib/repo/supabase";
import { SaveFailed } from "./SaveFailed";
afterEach(() => { cleanup(); vi.useRealTimers(); });

const reject = (reason: unknown) => act(() => { window.dispatchEvent(Object.assign(new Event("unhandledrejection", { cancelable: true }), { reason })); });
const failure = (res: () => Promise<Response>) => new SupabaseRepo("/api/data", res as never).journal.remove("j1").catch((e: unknown) => e);

it("a save nobody reported: one line, gone after 6 s; other errors stay quiet", async () => {
  const offline = await failure(async () => { throw new TypeError("Failed to fetch"); });
  const down = await failure(async () => new Response("{}", { status: 503 }));
  const full = await failure(async () => new Response(JSON.stringify({ upgrade: true, error: "My list is full on your plan." }), { status: 403 }));
  expect(offline).toBeInstanceOf(TypeError);   // unchanged: the topic saver tells a dropped connection by it and saves again
  vi.useFakeTimers();
  render(<SaveFailed />);
  reject(new Error("something else"));
  expect(screen.queryByTestId("save-failed")).toBeNull();
  for (const e of [offline, down]) { reject(e); expect(screen.getByTestId("save-failed").textContent).toBe("Couldn't save that. Check your connection and try again."); }
  reject(full);
  expect(screen.getByTestId("save-failed").textContent).toBe("My list is full on your plan.");
  act(() => { vi.advanceTimersByTime(6_100); });
  expect(screen.queryByTestId("save-failed")).toBeNull();
});

it("the sign-in ended (401): says so with a Log in link back to this page, once, even when the button swallows the error", async () => {
  window.history.replaceState(null, "", "/watchlist?s=1");
  render(<SaveFailed />);
  let e: unknown;
  await act(async () => { e = await failure(async () => new Response('{"error":"Sign in first"}', { status: 401 })); });   // caught: no unhandledrejection
  expect(screen.getByTestId("save-failed").textContent).toBe("You're signed out, so that wasn't saved.Log in");
  expect(screen.getByRole("link", { name: "Log in", hidden: true }).getAttribute("href")).toBe("/login?next=%2Fwatchlist%3Fs%3D1");
  reject(e);
  expect(screen.getByTestId("save-failed").textContent).toContain("You're signed out");
});
