// @vitest-environment jsdom
// Dec 24: waits that never ended, or ended with the wrong answer. A paper order with no connection stayed on "Placing…" with Back off;
// the parlay price check said nothing without a connection, and showed the old parlay's price under a changed one; Back from Stripe
// found the plan button still off.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { Body } from "@/components/combo/ComboTray";
import { PlanButton, type PlanCtx } from "@/components/pricing/Plans";
import { placeOrder } from "@/components/trade/TradeTicket";
import type { Leg } from "@/lib/combos";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const leg = (n: number): Leg => ({ market_id: `m${n}`, side_index: 0, question: `Team ${n} to win`, outcome: "Yes", event_id: `e${n}`, event: `Game ${n}`, url: "https://kalshi.com", kalshi_ticker: `KX-${n}`, ask: 0.6, fee: 0.01, q: 0.7, q_low: 0.65, v: 2 });
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
/** `price` answers the parlay price check; the page's own on/off questions get "on" and nothing else. */
const net = (price: (body: { legs: { ticker: string }[] }) => Promise<unknown>) => vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) =>
  url === "/api/combos/kalshi" ? (init?.method === "POST" ? price(JSON.parse(String(init.body))) : json({ enabled: true })) : { ok: false, status: 404, json: async () => ({}) }));
const tray = (legs: Leg[]) => <Body id="t" legs={legs} onRemove={() => {}} onClear={() => {}} />;
const checkButton = () => screen.findByRole("button", { name: "Check Kalshi parlay price" }) as Promise<HTMLButtonElement>;

describe("a paper order with no connection", () => {
  it("says nothing was placed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const r = await placeOrder({ extensionId: "x" } as never, {} as never);
    expect(r).toEqual({ ok: false, error: "Couldn't reach Kismet, so no order was placed. Check your connection and try again." });
  });
});

describe("Kalshi's price for the parlay", () => {
  it("no connection: says so, and the button works again", async () => {
    net(async () => { throw new TypeError("Failed to fetch"); });
    render(tray([leg(1), leg(2)]));
    const b = await checkButton();
    await act(async () => { fireEvent.click(b); });
    expect(screen.queryByText("Couldn't check Kalshi right now.")).not.toBeNull();
    expect((await checkButton()).disabled).toBe(false);
  });
  it("a bet added while it checks: the old parlay's price never shows, and the new one can be checked", async () => {
    let letGo = () => {};
    const wait = new Promise<void>((r) => { letGo = r; });
    net(async (b) => { if (b.legs.length === 2) await wait; return json({ ok: true, ticker: "T", ask: b.legs.length === 2 ? 0.5 : 0.2, ask_cents: 20 }); });
    const { rerender } = render(tray([leg(1), leg(2)]));
    const b = await checkButton();
    await act(async () => { fireEvent.click(b); });
    await act(async () => { rerender(tray([leg(1), leg(2), leg(3)])); });
    await act(async () => { letGo(); });
    expect(screen.queryByTestId("kalshi-quote")).toBeNull();
    const again = await checkButton();
    expect(again.disabled).toBe(false);
    await act(async () => { fireEvent.click(again); });
    expect(screen.queryByTestId("kalshi-quote")).not.toBeNull();
  });
});

describe("Kalshi's price for the parlay, left open (Dec 27)", () => {
  it("is looked up again every minute; nobody selling any more takes it off", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      let now: unknown = { ok: true, ticker: "T", ask: 0.5, ask_cents: 50 };
      net(async () => json(now));
      render(tray([leg(1), leg(2)]));
      const b = await checkButton();
      await act(async () => { fireEvent.click(b); });
      const first = screen.getByTestId("kalshi-quote").textContent;
      now = { ok: true, ticker: "T", ask: 0.4, ask_cents: 40 };
      await act(async () => { vi.advanceTimersByTime(60_000); });
      expect(screen.getByTestId("kalshi-quote").textContent).toContain("2.40x");
      expect(first).not.toContain("2.40x");
      now = { ok: false, error: "No one is selling this parlay on Kalshi right now." };
      await act(async () => { vi.advanceTimersByTime(60_000); });
      expect(screen.queryByTestId("kalshi-quote")).toBeNull();
      expect(screen.queryByText("No one is selling this parlay on Kalshi right now.")).not.toBeNull();
    } finally { vi.useRealTimers(); }
  });
});

describe("Back from Stripe", () => {
  it("the plan button works again when the phone brings the page back", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));   // left for Stripe: no answer to this page any more
    const ctx = { demo: false, auth: true, billing: true, signedIn: true, tier: "free" } as PlanCtx;
    render(<PlanButton id="pro" annual={false} ctx={ctx} featured />);
    const b = screen.getByRole("button") as HTMLButtonElement;
    await act(async () => { fireEvent.click(b); });
    expect(b.disabled).toBe(true);
    await act(async () => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); });
    expect(b.disabled).toBe(false);
  });
});
