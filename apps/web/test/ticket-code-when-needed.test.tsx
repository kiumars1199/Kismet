// @vitest-environment jsdom
// Dec 26: every page fetched the trade ticket's code (and the order checks it brings, about 30 kB compressed) for every visitor, then
// drew nothing unless trading is on for that person. The shell's gate fetches it only once the trade config says it is on.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let cfg: { enabled: boolean } | null = null;
const loaded = vi.fn();
vi.mock("@/lib/trade/ext", () => ({ useTradeConfig: () => cfg }));
vi.mock("next/dynamic", () => ({ default: (load: () => Promise<unknown>) => function Lazy() { loaded(); void load; return <div data-testid="ticket-host" />; } }));
vi.mock("@/components/trade/TradeTicket", () => ({ TicketHost: () => null }));
afterEach(() => { cleanup(); loaded.mockClear(); cfg = null; });

it("trading off for this visitor (signed out, or not allowed): the ticket's code is not asked for", async () => {
  const { TicketHost } = await import("@/components/shell/TicketGate");
  render(<TicketHost />);
  expect(screen.queryByTestId("ticket-host")).toBeNull();
  expect(loaded).not.toHaveBeenCalled();
});
it("trading on: the ticket host is there, as before", async () => {
  cfg = { enabled: true };
  const { TicketHost } = await import("@/components/shell/TicketGate");
  render(<TicketHost />);
  expect(screen.getByTestId("ticket-host")).toBeTruthy();
});
it("only the gate loads the ticket, and the shell loads the gate", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const users: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) && /from "@\/components\/trade\/TradeTicket"|import\("@\/components\/trade\/TradeTicket"\)/.test(readFileSync(p, "utf8"))) users.push(path.relative(root, p));
    }
  };
  for (const d of ["app", "components", "lib"]) walk(path.join(root, d));
  expect(users).toEqual(["components/shell/TicketGate.tsx"]);
  expect(readFileSync(path.join(root, "components/shell/LazyHosts.tsx"), "utf8")).toContain('import("@/components/shell/TicketGate")');
});
