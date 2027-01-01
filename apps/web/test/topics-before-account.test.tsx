// @vitest-environment jsdom
// A sport tapped before the account has loaded (Jan 1). The picker waits 8 s for the account and then saved anyway: the save went to
// this browser's own store and "worked", the tile stayed picked, and when the account arrived it un-picked itself with nothing said.
// Now that is a failed save: the tile falls back and the line says to tap it again.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let ready = false;
const patch = vi.fn(async (p: object) => p);
vi.mock("@/lib/api", () => ({ fetchMeta: () => new Promise(() => {}) }));
vi.mock("@/lib/repo", () => ({
  isRepoReady: () => ready, repoReady: new Promise<void>(() => {}),
  getRepo: () => ({ profile: { patch }, profileSnapshot: () => ({ favorite_topics: [], topics_off: false }) }),
}));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: [] }) }));
const { TopicsPicker } = await import("@/components/settings/TopicsPicker");

beforeEach(() => { ready = false; patch.mockClear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const tile = () => screen.getAllByRole("button").find((b) => b.getAttribute("aria-pressed") !== null)!;

it("the account never arrives: nothing is saved to the browser's own store, and the tile says to try again", async () => {
  render(<TopicsPicker />);
  const name = tile().textContent!;
  await act(async () => { fireEvent.click(tile()); });
  expect(tile().getAttribute("aria-pressed")).toBe("true");   // shown at once, while it waits
  await act(async () => { await vi.advanceTimersByTimeAsync(8_500); });
  expect(patch).not.toHaveBeenCalled();
  expect(tile().getAttribute("aria-pressed")).toBe("false");
  expect(document.body.textContent).toContain("Couldn't save");
  expect(document.body.textContent).toContain(name.trim().split(/\s{2,}/)[0]!.slice(0, 3));
});

it("the account is there: the tap is saved", async () => {
  ready = true;
  render(<TopicsPicker />);
  await act(async () => { fireEvent.click(tile()); await vi.advanceTimersByTimeAsync(600); });
  expect(patch).toHaveBeenCalledTimes(1);
});
