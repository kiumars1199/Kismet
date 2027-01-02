// @vitest-environment jsdom
// Dec 27: on a result, tapping the other side changed the figures but not the address, which kept naming the side the page opened with.
// Pulling down to refresh on "No" brought back "Yes", and a copied address opened the wrong side. The address follows the side shown,
// in place (Back still leaves the bet), and without asking for the bet again. Only where checks are unlimited: Free's one check a day is
// counted per side, so there the address keeps the side that was checked and a refresh shows the result again, not "you've used it".
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildCheck, type CheckResponse } from "@/lib/check/response";
import type { MeResponse } from "@/lib/me";
import type { StoreMarket } from "@/lib/types";

const paid: MeResponse = { user: { id: "u1", email: "a@b.co" } as MeResponse["user"], tier: "pro", status: "active", current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
let me: MeResponse = paid;
const free: MeResponse = { user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/lib/me", () => ({ useMe: () => me }));
let leftHeader: string | null = null;   // X-Checks-Left: the server sends it on Free only
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { CheckClient } from "@/components/check/CheckClient";

const all = (JSON.parse(readFileSync("test/fixtures/markets.json", "utf8")) as { markets: StoreMarket[] }).markets;
const answer = (): CheckResponse => {
  for (const m of all) { const c = buildCheck(m, 0, undefined, 10); if (c && !c.result.error && c.sides.length === 2 && c.sides.every((s) => s.base.buyable !== false)) return c; }
  throw new Error("no two-sided bet in the fixtures");
};
let checks = 0;
const at = () => window.location.pathname + window.location.search;
const sideButtons = () => [...screen.getByRole("group", { name: "Side" }).querySelectorAll("button")];
const open = async (address: string) => {
  window.history.replaceState(null, "", address);
  checks = 0;
  const c = answer();
  vi.stubGlobal("fetch", vi.fn((url: string) => { if (url === "/api/check") checks++; return Promise.resolve(new Response(JSON.stringify(url === "/api/check" ? c : url.startsWith("/api/check/bigger") ? { bigger: null } : { words: [] }), url === "/api/check" && leftHeader !== null ? { headers: { "x-checks-left": leftHeader } } : undefined)); }));
  await act(async () => { render(<CheckClient />); });
  await waitFor(() => expect(screen.getByTestId("check-verdict")).toBeTruthy());
};
beforeEach(() => { window.history.replaceState(null, "", "/check"); me = paid; leftHeader = null; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

it("the address names the side on screen, in place, and the bet is not asked for again", async () => {
  await open("/check?m=1&side=0");
  const entries = window.history.length;
  expect(checks).toBe(1);
  await act(async () => { fireEvent.click(sideButtons()[1]!); });
  expect(sideButtons()[1]!.getAttribute("aria-pressed")).toBe("true");
  expect(at()).toBe("/check?m=1&side=1");
  await act(async () => { fireEvent.click(sideButtons()[0]!); });
  expect(at()).toBe("/check?m=1&side=0");
  await act(async () => { fireEvent.click(sideButtons()[0]!); });   // the side already shown: nothing to do
  expect(at()).toBe("/check?m=1&side=0");
  expect(window.history.length).toBe(entries);   // replaced, never pushed: Back still leaves the bet
  expect(checks).toBe(1);
});

it("an address with no side in it gets one once the other side is tapped", async () => {
  await open("/check?m=1");
  await act(async () => { fireEvent.click(sideButtons()[1]!); });
  expect(at()).toBe("/check?m=1&side=1");
  expect(checks).toBe(1);
});

it("on another page (a bet's own page embeds the checker) the address is left alone", async () => {
  window.history.replaceState(null, "", "/somewhere?m=1&side=0");
  const c = answer();
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url === "/api/check" ? c : { words: [] })))));
  await act(async () => { render(<CheckClient />); });
  await waitFor(() => expect(screen.getByTestId("check-verdict")).toBeTruthy());
  await act(async () => { fireEvent.click(sideButtons()[1]!); });
  expect(at()).toBe("/somewhere?m=1&side=0");
});

it("on Free the address keeps the side that was checked: a refresh re-opens it for free, the other side would be a second check", async () => {
  me = free; leftHeader = "0";
  await open("/check?m=1&side=0");
  await act(async () => { fireEvent.click(sideButtons()[1]!); });
  expect(sideButtons()[1]!.getAttribute("aria-pressed")).toBe("true");   // the figures still switch
  expect(at()).toBe("/check?m=1&side=0");
  expect(checks).toBe(1);
});

it("signed out (the plan not known yet, the answer says how many checks are left): the same", async () => {
  me = { ...free, user: null }; leftHeader = "0";
  await open("/check?m=1&side=0");
  await act(async () => { fireEvent.click(sideButtons()[1]!); });
  expect(at()).toBe("/check?m=1&side=0");
});
