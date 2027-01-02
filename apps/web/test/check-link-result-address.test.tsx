// @vitest-environment jsdom
// Dec 27: a result from a pasted link had no address of its own, so a refresh (or the phone reloading the tab) came back to an empty page.
// It takes the address a result opened from search has, in place, and that address is not checked a second time.
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildCheck, type CheckResponse } from "@/lib/check/response";
import type { MeResponse } from "@/lib/me";
import type { StoreMarket } from "@/lib/types";

const me: MeResponse = { user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/lib/me", () => ({ useMe: () => me }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { CheckClient } from "@/components/check/CheckClient";

const all = (JSON.parse(readFileSync("test/fixtures/markets.json", "utf8")) as { markets: StoreMarket[] }).markets;
const answer = (): CheckResponse => {
  for (const m of all) { const c = buildCheck(m, 0, undefined, 10); if (c && !c.result.error && c.result.payout !== null) return c; }
  throw new Error("no bet with a price in the fixtures");
};
let checks: string[] = [];
const at = () => window.location.pathname + window.location.search;
const paste = async (c: CheckResponse | { hits: unknown[] }, link = "https://polymarket.com/event/some-game") => {
  checks = [];
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => { if (url === "/api/check") checks.push(String(init?.body)); return Promise.resolve(new Response(JSON.stringify(url === "/api/check" ? c : url.startsWith("/api/check/bigger") ? { bigger: null } : { words: [] }), url === "/api/check" ? { headers: { "x-checks-left": "0" } } : undefined)); }));
  await act(async () => { render(<CheckClient />); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: link } }); });
  await act(async () => { fireEvent.submit(screen.getByLabelText("Bet link or words").closest("form")!); });
};
beforeEach(() => window.history.replaceState(null, "", "/check"));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

it("the result's address names the bet and the side, in place, and it is checked once", async () => {
  const c = answer();
  const entries = window.history.length;
  await paste(c);
  await waitFor(() => expect(screen.getByTestId("check-verdict")).toBeTruthy());
  expect(at()).toBe(`/check?m=${encodeURIComponent(c.market.id)}&side=${c.side}`);
  expect(window.history.length).toBe(entries);
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(checks).toHaveLength(1);
  expect(JSON.parse(checks[0]!).link).toBe("https://polymarket.com/event/some-game");
});

it("a Kalshi link matched to the bet keeps the plain address: its answer carries Kalshi's own prices, which the address would not bring back", async () => {
  const c: CheckResponse = { ...answer(), kalshi: { ticker: "KXABC-1", prices: { 0: 0.6, 1: 0.41 } } };
  await paste(c, "https://kalshi.com/markets/kxabc/abc/kxabc-1");
  await waitFor(() => expect(screen.getByTestId("check-verdict")).toBeTruthy());
  expect(at()).toBe("/check");
});

it("a second link pasted over a result: the address names the bet on screen, not the one before", async () => {
  for (const [link, kalshi] of [["https://polymarket.com/event/other-game", undefined], ["https://kalshi.com/markets/kxabc/abc/kxabc-1", { ticker: "KXABC-1", prices: { 0: 0.6, 1: 0.41 } }]] as const) {
    const c = answer();
    await paste(c);
    await waitFor(() => expect(screen.getByTestId("check-verdict")).toBeTruthy());
    const next = { ...c, market: { ...c.market, id: "other" }, ...(kalshi ? { kalshi } : {}) } as CheckResponse;
    vi.stubGlobal("fetch", vi.fn((url: string) => { if (url === "/api/check") checks.push(url); return Promise.resolve(new Response(JSON.stringify(url === "/api/check" ? next : url.startsWith("/api/check/bigger") ? { bigger: null } : { words: [] }))); }));
    await act(async () => { fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: link } }); });
    await act(async () => { fireEvent.submit(screen.getByLabelText("Bet link or words").closest("form")!); });
    await waitFor(() => expect(at()).toBe(`/check?m=other&side=${c.side}`));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(checks).toHaveLength(2);   // each link once
    cleanup(); window.history.replaceState(null, "", "/check");
  }
});

it("a link we can't answer leaves the address alone", async () => {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url === "/api/check" ? new Response("{}", { status: 404 }) : new Response(JSON.stringify({ words: [] })))));
  await act(async () => { render(<CheckClient />); });
  await act(async () => { fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "https://polymarket.com/event/gone" } }); });
  await act(async () => { fireEvent.submit(screen.getByLabelText("Bet link or words").closest("form")!); });
  await waitFor(() => expect(screen.getByTestId("check-missing")).toBeTruthy());
  expect(at()).toBe("/check");
});
