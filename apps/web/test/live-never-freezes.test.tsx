// @vitest-environment jsdom
// Dec 24: one lost request stopped the Live page's prices for good, still under "Kalshi's price right now".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveBoard } from "@/app/live/LiveBoard";
import { ShareSheet } from "@/components/share/ShareSheet";
import type { LiveBody } from "@/lib/live";

const at = (ask: number) => ({ games: [{ key: "g", title: "A at B", lines: [{ ticker: "T", title: "A to beat B", ask, url: "https://kalshi.com/x" }] }] }) as unknown as LiveBody;
const lost = (_: string, i?: RequestInit) => new Promise<Response>((_ok, no) => i?.signal?.addEventListener("abort", () => no(i.signal!.reason)));
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("a lost request: the next one still goes out, and the price moves", async () => {
  let n = 0;
  vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => (++n === 1 ? lost(u, i) : Promise.resolve(Response.json(at(0.6))))));
  render(<LiveBoard initial={at(0.4)} />);
  expect(screen.getByText("Kalshi price 40%")).toBeTruthy();
  await pass(31_000);
  expect(screen.getByText("Kalshi price 60%")).toBeTruthy();
  expect(screen.queryByTestId("live-late")).toBeNull();
});
it("no answers for a while: it says the prices may be old, until new ones come", async () => {
  let dead = true;
  vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => (dead ? lost(u, i) : Promise.resolve(Response.json(at(0.6))))));
  render(<LiveBoard initial={at(0.4)} />);
  await pass(20_000);
  expect(screen.queryByTestId("live-late")).toBeNull();
  await pass(40_000);
  expect(screen.getByTestId("live-late").textContent).toBe("These prices may be out of date. Trying to get new ones.");
  dead = false;
  await pass(25_000);
  expect(screen.queryByTestId("live-late")).toBeNull();
  expect(screen.getByText("Kalshi price 60%")).toBeTruthy();
});
it("Kalshi doesn't answer our server: the games stay, and are called old only after a while", async () => {
  let down = true;
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(down ? { games: [], at: 0, unavailable: true } : at(0.6))));
  render(<LiveBoard initial={at(0.4)} />);
  await pass(11_000);
  expect(screen.getByText("Kalshi price 40%")).toBeTruthy();
  expect(screen.queryByTestId("live-down")).toBeNull();
  expect(screen.queryByTestId("live-late")).toBeNull();
  await pass(30_000);
  expect(screen.getByText("Kalshi price 40%")).toBeTruthy();
  expect(screen.getByTestId("live-late")).toBeTruthy();
  down = false;
  await pass(11_000);
  expect(screen.getByText("Kalshi price 60%")).toBeTruthy();
  expect(screen.queryByTestId("live-late")).toBeNull();
});
it("Kalshi doesn't answer and there was nothing on the page: it says so", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ games: [], at: 0, unavailable: true })));
  render(<LiveBoard />);
  await pass(10);
  expect(screen.getByTestId("live-down")).toBeTruthy();
});
it("no games, then no answers for a while: it no longer says there are none", async () => {
  let dead = true;
  vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => (dead ? lost(u, i) : Promise.resolve(Response.json({ games: [] })))));
  render(<LiveBoard initial={{ games: [] } as unknown as LiveBody} />);
  expect(screen.getByTestId("live-empty")).toBeTruthy();
  await pass(60_000);
  expect(screen.queryByTestId("live-empty")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Couldn't get the live prices");
  dead = false;
  await pass(25_000);
  expect(screen.getByTestId("live-empty")).toBeTruthy();
});
it("the share card can't be made: it says so instead of waiting", async () => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
  render(<ShareSheet marketId="1" />);
  fireEvent.click(screen.getByTestId("share-bet"));
  await pass(10);
  expect(screen.getByText(/The image isn.t available right now\. You can still copy the link\./)).toBeTruthy();
});
