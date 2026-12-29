// @vitest-environment jsdom
// Dec 29: a Pro member whose sign-in ended with Live open read "Live bets are on Pro. See plans". Now it says they're signed out, and how to come back.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveBoard } from "@/app/live/LiveBoard";
import type { LiveBody } from "@/lib/live";

const body = { games: [{ key: "g", title: "A at B", lines: [{ ticker: "T", title: "A to beat B", ask: 0.4, url: "https://kalshi.com/x" }] }] } as unknown as LiveBody;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
let status = 200;
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("fetch", vi.fn(async () => Response.json(status === 200 ? body : { error: "x" }, { status }))); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("signed out: Log in, not See plans; signed in again in another tab, the prices are back", async () => {
  status = 401;
  render(<LiveBoard initial={body} />);
  await pass(11_000);
  expect(screen.getByTestId("live-signed-out").textContent).toContain("You're signed out");
  expect(screen.getByRole("link", { name: /Log in/ }).getAttribute("href")).toBe("/login?next=%2Flive&ended=1");
  expect(screen.queryByText("See plans")).toBeNull();
  status = 200;
  await pass(11_000);
  expect(screen.queryByTestId("live-signed-out")).toBeNull();
  expect(screen.getByText("Kalshi price 40%")).toBeTruthy();
});

it("on Free: See plans, as before", async () => {
  status = 403;
  render(<LiveBoard initial={body} />);
  await pass(11_000);
  expect(screen.getByTestId("live-upgrade").textContent).toContain("See plans");
});
