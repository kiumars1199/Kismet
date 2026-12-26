// @vitest-environment jsdom
// Dec 26: the closest open bets were asked for once. A page left open kept last night's prices, and games that had started.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/screener/IceHome", () => ({ IceRow: ({ r }: { r: { market: { id: string }; side: { ask: number } } }) => <p data-testid="row">{`${r.market.id} ${r.side.ask}`}</p> }));
vi.mock("@/components/market/BetCard", () => ({ BetCard: ({ r }: { r: { market: { id: string }; side: { ask: number } } }) => <p data-testid="row">{`${r.market.id} ${r.side.ask}`}</p> }));

import { Closest } from "@/components/screener/Closest";
import { KalshiNearest } from "@/components/screener/KalshiNearest";
import { LIST_LOOK_MS } from "@/components/screener/useLiveKalshi";
import { defaultState } from "@/lib/filters/state";
import { AWAY_MS } from "@/lib/online";

const market = (id: string, ask: number, at: number) => { const s = { side_index: 0, outcome: "Yes", ask, xvenue: { venue: "kalshi", ticker: "T", ask, at } }; return { id, question: id, sides: [s], best: s }; };
const row = (id: string, ask: number, at = 100) => { const m = market(id, ask, at); return { market: m, side: m.best }; };
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
const see = (v: "hidden" | "visible") => { vi.spyOn(document, "visibilityState", "get").mockReturnValue(v); document.dispatchEvent(new Event("visibilitychange")); };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const shown = () => screen.queryAllByTestId("row").map((e) => e.textContent);
const state = { ...defaultState(), topics: ["nba"] } as never;

let list: () => Response;
let one: () => Response;
beforeEach(() => {
  vi.useFakeTimers();
  one = () => new Response("{}", { status: 503 });
  vi.stubGlobal("fetch", vi.fn(async (u: string) => (/^\/api\/(flags|markets)(\?|$)/.test(String(u)) ? list() : one())));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe.each([["Closest", Closest], ["KalshiNearest", KalshiNearest]] as const)("%s left open", (_, C) => {
  it("back after a while: looked for again; what is on screen stays when that can't be had", async () => {
    list = () => json({ rows: [row("kalshi:OLD", 0.5)] });
    render(<C state={state} />);
    await pass(0);
    expect(shown()).toEqual(["kalshi:OLD 0.5"]);
    list = () => new Response("{}", { status: 500 });
    see("hidden"); await pass(AWAY_MS); see("visible"); await pass(0);
    expect(shown()).toEqual(["kalshi:OLD 0.5"]);
    expect(screen.queryByTestId("nearest-failed")).toBeNull();
    list = () => json({ rows: [row("kalshi:NEW", 0.6)] });
    see("hidden"); await pass(AWAY_MS); see("visible"); await pass(0);
    expect(shown()).toEqual(["kalshi:NEW 0.6"]);
  });
});

it("KalshiNearest: Kalshi's newer price lands on the card while it is on screen", async () => {
  list = () => json({ rows: [row("kalshi:A", 0.5)] });
  render(<KalshiNearest state={state} />);
  await pass(0);
  one = () => json({ market: market("kalshi:A", 0.55, 160) });
  await pass(LIST_LOOK_MS + 100);
  expect(shown()).toEqual(["kalshi:A 0.55"]);
});
