// @vitest-environment jsdom
// Dec 29: one failed refresh wiped every box of a dashboard to "Couldn't load this box" for 2 minutes, and hidden tabs went on asking.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelBody } from "@/components/dashboards/panels";
import type { DashboardPanel } from "@/lib/repo/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboards" }));
let up = true, hidden = false;
const asked = vi.fn(async () => {
  if (!up) throw new TypeError("Load failed");
  return new Response(JSON.stringify({ rows: [], total: 0, page: 1, page_size: 6, pages: 1, kalshi: { total: 0, rows: [] } }), { status: 200, headers: { "Content-Type": "application/json" } });
});
const list = { panel_id: "p2", kind: "preset_table", preset_id: "builtin:best", x: 0, y: 0, w: 6, h: 4 } as unknown as DashboardPanel;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = (on: boolean) => act(async () => { hidden = !on; document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(1_000); });

beforeEach(() => {
  vi.useFakeTimers();
  up = true; hidden = false; asked.mockClear();
  vi.stubGlobal("fetch", asked);
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("a failed refresh leaves the box as it was; only one that keeps failing says so", async () => {
  render(<PanelBody panel={list} />);
  await pass(1_000);
  expect(document.body.textContent).toContain("Nothing matches this view right now.");
  up = false;
  await pass(130_000);
  expect(document.body.textContent).toContain("Nothing matches this view right now.");
  for (let i = 0; i < 6; i++) { window.dispatchEvent(new Event("scroll")); await pass(120_000); }
  expect(document.body.textContent).toContain("Couldn't load this box");
});

it("a hidden page asks nothing, and asks at once when someone comes back", async () => {
  render(<PanelBody panel={list} />);
  await pass(1_000);
  const first = asked.mock.calls.length;
  await show(false);
  await pass(600_000);
  expect(asked.mock.calls.length).toBe(first);
  await show(true);
  expect(asked.mock.calls.length).toBeGreaterThan(first);
});
