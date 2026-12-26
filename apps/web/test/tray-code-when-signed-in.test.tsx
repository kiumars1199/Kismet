// @vitest-environment jsdom
// Dec 26: every page fetched the parlay tray for every visitor. A parlay needs an account, so signed out it always drew nothing.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TrayGate } from "@/components/combo/TrayGate";

let me: { user: { id: string } | null } | null = null;
vi.mock("@/lib/me", () => ({ useMe: () => me }));
vi.mock("next/dynamic", () => ({ default: () => function Lazy() { return <div data-testid="tray" />; } }));
afterEach(() => { cleanup(); me = null; delete document.body.dataset.session; });

it("signed out: no tray, before and after the site has said who this is", () => {
  document.body.dataset.session = "out";
  const view = render(<TrayGate />);
  expect(screen.queryByTestId("tray")).toBeNull();
  me = { user: null };
  view.rerender(<TrayGate />);
  expect(screen.queryByTestId("tray")).toBeNull();
});
it("a page that is the same for everyone says signed out: the tray comes once the account is known", () => {
  document.body.dataset.session = "out";
  const view = render(<TrayGate />);
  me = { user: { id: "u1" } };
  view.rerender(<TrayGate />);
  expect(screen.getByTestId("tray")).toBeTruthy();
});
it("signed in, or accounts off (the demo): there at once, without waiting for the account", () => {
  for (const session of ["in", undefined]) {
    if (session) document.body.dataset.session = session; else delete document.body.dataset.session;
    render(<TrayGate />);
    expect(screen.getByTestId("tray"), String(session)).toBeTruthy();
    cleanup();
  }
});
it("the shell loads the gate, and the tray itself early only when signed in", () => {
  const shell = readFileSync(path.resolve(import.meta.dirname, "../components/shell/LazyHosts.tsx"), "utf8");
  expect(shell).toContain('import("@/components/combo/TrayGate")');
  expect(shell).toMatch(/dataset\.session !== "out"\) void import\("@\/components\/combo\/ComboTray"\)/);
});
