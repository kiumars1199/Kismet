// @vitest-environment jsdom
// docs/19 P2c: the first-run tour starts only when asked (after setup, or Replay), Skip is on every step and ends it
// for good, and it still works when a step's target isn't on the page.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TOUR_KEY, Tour } from "./Tour";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
/** A rendered bet card (jsdom has no layout, so the rect is stubbed). */
function addCard() {
  const el = document.createElement("article");
  el.setAttribute("data-row", "");
  el.getBoundingClientRect = () => ({ x: 20, y: 100, left: 20, top: 100, right: 340, bottom: 300, width: 320, height: 200, toJSON() {} }) as DOMRect;
  document.body.appendChild(el);
  return el;
}
afterEach(() => { cleanup(); vi.useRealTimers(); document.querySelectorAll("article[data-row]").forEach((n) => n.remove()); localStorage.clear(); history.replaceState(null, "", "/"); document.querySelectorAll('[aria-label="Market details"]').forEach((n) => n.remove()); });

describe("first-run tour", () => {
  it("doesn't show unless started", () => {
    render(<Tour />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("starts after setup, has Skip on every step, and Skip ends it for good", async () => {
    addCard();
    localStorage.setItem(TOUR_KEY, "1");
    render(<Tour />);
    for (let i = 1; i <= 4; i++) {
      expect(await screen.findByText(`${i} of 5`)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Skip tour" })).toBeTruthy();
      act(() => { fireEvent.click(screen.getByRole("button", { name: "Next" })); });
    }
    expect(screen.getByText("5 of 5")).toBeTruthy();
    act(() => { fireEvent.click(screen.getByRole("button", { name: "Skip tour" })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(TOUR_KEY)).toBeNull();
  });

  it("step 1 describes what the card shows: the multiplier it pays, not \"$10 wins\"", async () => {
    addCard();
    localStorage.setItem(TOUR_KEY, "1");
    render(<Tour />);
    const body = (await screen.findByRole("dialog")).textContent ?? "";
    expect(body).toContain("1.45x");
    expect(body).not.toContain("$10");
  });

  it("every step is in a new bettor's words: no \"market\", \"ticker\" or \"flagged\" (Dec 23)", async () => {
    addCard();
    localStorage.setItem(TOUR_KEY, "1");
    render(<Tour />);
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      seen.push((await screen.findByRole("dialog")).textContent ?? "");
      if (i < 4) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(seen[2]).toContain("Search any bet");
    expect(seen[2]).toContain("Type a team or a topic");
    expect(seen[4]).toContain("how our past picks did");
    for (const t of [seen[0], seen[1], seen[2], seen[4]]) expect(t).not.toMatch(/ticker|flagged|market/i);   // step 4 (saving and alerts) is not this change's
  });

  it("replays from /?tour=1 and drops the param from the URL; Escape skips", async () => {
    addCard();
    history.replaceState(null, "", "/?tour=1&view=flags");
    render(<Tour />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(location.search).toBe("?view=flags");
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits while the bet drawer is open (one modal on top) and resumes at the same step once it closes", async () => {
    addCard();
    localStorage.setItem(TOUR_KEY, "1");
    const drawer = document.createElement("div");
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "Market details");
    document.body.appendChild(drawer);
    render(<Tour />);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByTestId("tour")).toBeNull();
    expect(localStorage.getItem(TOUR_KEY)).toBe("1");   // not consumed: it is only waiting
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(localStorage.getItem(TOUR_KEY)).toBe("1");   // Escape belongs to the drawer
    act(() => { drawer.remove(); });
    expect(await screen.findByText("1 of 5")).toBeTruthy();
  });

  it("step 1 waits for a card: nothing shows over an empty list, and it opens once a card renders", async () => {
    localStorage.setItem(TOUR_KEY, "1");
    render(<Tour />);
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    expect(screen.queryByRole("dialog")).toBeNull();   // no card yet: not a bubble over nothing
    act(() => { addCard(); });
    expect(await screen.findByText("1 of 5", {}, { timeout: 2_000 })).toBeTruthy();
  });

  it("with no card after the wait, step 1 is skipped and the tour starts at step 2", async () => {
    vi.useFakeTimers();
    localStorage.setItem(TOUR_KEY, "1");
    render(<Tour />);
    await act(async () => { await vi.advanceTimersByTimeAsync(11_000); });
    expect(screen.getByText("2 of 5")).toBeTruthy();
    expect(screen.queryByText("1 of 5")).toBeNull();
  });

  it("T-wt2d: with no cards but an empty state on the page, step 1 points at that empty state (it doesn't wait ten seconds and vanish)", async () => {
    const el = document.createElement("div");
    el.setAttribute("data-tour-empty", "");
    el.getBoundingClientRect = () => ({ x: 20, y: 300, left: 20, top: 300, right: 340, bottom: 460, width: 320, height: 160, toJSON() {} }) as DOMRect;
    document.body.appendChild(el);
    localStorage.setItem(TOUR_KEY, "1");
    try {
      render(<Tour />);
      expect(await screen.findByText("1 of 5")).toBeTruthy();
      expect(screen.getByText(/No open bets/i)).toBeTruthy();   // its own words: not "Each card is a bet"
      expect(screen.queryByText(/Each card is a bet/)).toBeNull();
      act(() => { fireEvent.click(screen.getByRole("button", { name: "Next" })); });
      expect(await screen.findByText("2 of 5")).toBeTruthy();
    } finally { el.remove(); }
  });
});
