// @vitest-environment jsdom
// Dec 24: a lost /api/me left the plan unknown, and a lost /api/data left My bets loading, for the whole visit. And "Bring your saved items?" stayed
// on "Importing…" with no connection, or closed for good when refused.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AGAIN_MS } from "@/lib/ask";
import { _resetMe, currentMe, loadMe } from "@/lib/me";
import { openAccount } from "@/lib/repo/boot";

const me = { user: { id: "u1", email: "a@b.c" }, tier: "pro", status: "active", current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
const lostThen = (body: unknown) => { let n = 0; return vi.fn(() => (++n === 1 ? new Promise<Response>(() => {}) : Promise.resolve(Response.json(body)))); };
beforeEach(() => { _resetMe(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

it("a lost /api/me is asked again and answers", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", lostThen(me));
  void loadMe();
  await vi.advanceTimersByTimeAsync(AGAIN_MS);
  expect(currentMe()?.tier).toBe("pro");
});
it("lost saved bets are asked for again and load", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", lostThen({ journal: [{ id: "j1" }], profile: {} }));
  const p = openAccount();
  await vi.advanceTimersByTimeAsync(AGAIN_MS);
  expect((await p).snapshot("journal")).toEqual([{ id: "j1" }]);
});
it.each([["no connection", () => Promise.reject(new TypeError("Load failed"))], ["refused", () => Promise.resolve(new Response("{}", { status: 500 }))]])("import, %s: says so, keeps the items, and can be tried again", async (_, answer) => {
  localStorage.setItem("me:v1:watchlist", JSON.stringify([{ id: "w1", market_id: "1", side_index: 0, created_at: "2026-12-01T00:00:00Z" }]));
  let posts = 0;
  vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => (i?.method === "POST" ? (++posts === 1 ? answer() : Promise.resolve(Response.json({ imported: { watchlist: 1 } }))) : Promise.resolve(Response.json(u === "/api/me" ? me : { profile: {} })))));
  vi.resetModules();
  vi.doMock("@/lib/repo", async (real) => ({ ...(await real<object>()), DEMO_MODE: false }));
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  const { AuthBoot } = await import("@/components/auth/AuthBoot");
  render(<AuthBoot />);
  fireEvent.click(await screen.findByText("Import"));
  expect((await screen.findByRole("alert")).textContent).toContain("They're still saved in this browser");
  expect(localStorage.getItem("me:v1:watchlist")).toContain("w1");
  fireEvent.click(screen.getByText("Import"));
  await waitFor(() => expect(localStorage.getItem("me:v1:watchlist")).toBeNull());
  expect(posts).toBe(2);
});
it("import, some bets had no room in the account: that list stays in this browser, the rest is cleared", async () => {
  localStorage.setItem("me:v1:watchlist", JSON.stringify([1, 2].map((n) => ({ id: `w${n}`, market_id: `${n}`, side_index: 0, created_at: "2026-12-01T00:00:00Z" }))));
  localStorage.setItem("me:v1:presets", JSON.stringify([{ id: "p1", name: "Mine", created_at: "2026-12-01T00:00:00Z" }]));
  vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => Promise.resolve(Response.json(i?.method === "POST" ? { imported: { watchlist: 1, presets: 1 } } : u === "/api/me" ? me : { profile: {} }))));
  vi.resetModules();
  vi.doMock("@/lib/repo", async (real) => ({ ...(await real<object>()), DEMO_MODE: false }));
  const { AuthBoot } = await import("@/components/auth/AuthBoot");
  render(<AuthBoot />);
  fireEvent.click(await screen.findByText("Import"));
  await waitFor(() => expect(localStorage.getItem("me:v1:presets")).toBeNull());
  expect(localStorage.getItem("me:v1:watchlist")).toContain("w2");
});
