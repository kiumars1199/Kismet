// @vitest-environment jsdom
// Dec 26: cards on Today keep Kalshi's price while the list is open, and nothing else about the list changes.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";
import type { Market } from "@/lib/types";

const asked: string[] = [];
let answer: (id: string) => Promise<Market>;
vi.mock("@/lib/api", () => ({ fetchRow: (id: string) => { asked.push(id); return answer(id); } }));
const { LIST_LOOK_MS, useLiveKalshi } = await import("./useLiveKalshi");

const side = (i: 0 | 1, ask: number, at?: number) => ({ side_index: i, outcome: i ? "No" : "Yes", ask, ...(at === undefined ? {} : { xvenue: { venue: "kalshi", ticker: "T", ask, at } }) });
const market = (id: string, ask: number, at?: number) => ({ id, question: `Q ${id}`, sides: [side(0, ask, at), side(1, 1 - ask, at)], best: side(0, ask, at) }) as unknown as Market;
const row = (id: string, ask: number, at?: number) => { const m = market(id, ask, at); return { market: m, side: m.sides[0], moreInEvent: 2 } as unknown as ApiRow; };
const see = (v: "hidden" | "visible") => { vi.spyOn(document, "visibilityState", "get").mockReturnValue(v); document.dispatchEvent(new Event("visibilitychange")); };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const asks = (rows?: ApiRow[]) => rows?.map((r) => r.side.ask);

beforeEach(() => { vi.useFakeTimers(); asked.length = 0; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("Kalshi cards in an open list", () => {
  const rows = [row("kalshi:A", 0.6, 100), row("0xpoly", 0.5), row("kalshi:B", 0.7, 100)], more = [row("kalshi:C", 0.8, 100)];

  it("take the newer price in place: same cards, same order, their own extras kept; only Kalshi bets are asked for", async () => {
    answer = async (id) => market(id, 0.55, 160);
    const { result } = renderHook(() => useLiveKalshi(rows, more));
    expect(result.current.rows).toBe(rows);
    expect(asked).toEqual([]);   // nothing extra on opening
    await pass(LIST_LOOK_MS);
    expect(asked).toEqual(["kalshi:A", "kalshi:B", "kalshi:C"]);
    expect(asks(result.current.rows)).toEqual([0.55, 0.5, 0.55]);
    expect(asks(result.current.more)).toEqual([0.55]);
    expect(result.current.rows!.map((r) => r.market.id)).toEqual(rows.map((r) => r.market.id));
    expect(result.current.rows![0]).toMatchObject({ moreInEvent: 2, market: { question: "Q kalshi:A", best: { ask: 0.55 } } });
    expect(result.current.rows![1]).toBe(rows[1]);
  });

  it("back from Kalshi after 30 seconds: asked at once", async () => {
    answer = async (id) => market(id, 0.65, 130);
    const { result } = renderHook(() => useLiveKalshi(rows, undefined));
    see("hidden");
    await pass(30_000);
    expect(asked).toEqual([]);
    await act(async () => { see("visible"); await vi.advanceTimersByTimeAsync(0); });
    expect(asks(result.current.rows)).toEqual([0.65, 0.5, 0.65]);
  });

  it("an older answer, no seller, or no answer: the card stays as it was", async () => {
    answer = async (id) => { if (id === "kalshi:A") return market(id, 0.9, 50); if (id === "kalshi:B") return market(id, 1); throw new Error("HTTP 404"); };
    const { result } = renderHook(() => useLiveKalshi(rows, more));
    await pass(LIST_LOOK_MS);
    expect(asked).toHaveLength(3);
    expect(result.current.rows).toBe(rows);
    expect(result.current.more).toBe(more);
  });

  it("one look without an answer, or with an older or empty one, keeps the newer price already on the card", async () => {
    answer = async (id) => market(id, 0.55, 160);
    const { result } = renderHook(() => useLiveKalshi(rows, more));
    await pass(LIST_LOOK_MS);
    answer = async (id) => { if (id === "kalshi:A") throw new Error("HTTP 503"); return id === "kalshi:B" ? market(id, 0.9, 120) : market(id, 1); };
    await pass(LIST_LOOK_MS);
    expect([asks(result.current.rows), asks(result.current.more)]).toEqual([[0.55, 0.5, 0.55], [0.55]]);
    answer = async (id) => market(id, 0.45, 280);
    await pass(LIST_LOOK_MS);
    expect(asks(result.current.rows)).toEqual([0.45, 0.5, 0.45]);
  });

  it("a list asked for again with a newer price wins over what was read before", async () => {
    answer = async (id) => market(id, 0.55, 160);
    const { result, rerender } = renderHook(({ r }) => useLiveKalshi(r, undefined), { initialProps: { r: rows } });
    await pass(LIST_LOOK_MS);
    rerender({ r: [row("kalshi:A", 0.5, 200)] });
    expect(asks(result.current.rows)).toEqual([0.5]);
  });

  it("no Kalshi bets in the list: it never asks", async () => {
    renderHook(() => useLiveKalshi([rows[1]!], undefined));
    await pass(3 * LIST_LOOK_MS);
    expect(asked).toEqual([]);
  });
});
