// @vitest-environment jsdom
// Dec 26: cards on Today keep Kalshi's price while the list is open, and nothing else about the list changes.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";
import type { Market } from "@/lib/types";

const asked: string[] = [];
let answer: (id: string) => Promise<Market>;
vi.mock("@/lib/api", () => ({ fetchRow: (id: string) => { asked.push(id); return answer(id); } }));
const { inTurn, LIST_LOOK_MS, LOOK_MAX, useLiveKalshi, useLiveKalshiRows } = await import("./useLiveKalshi");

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

describe("the rows of All bets with Kalshi picked (Dec 27)", () => {
  const krow = (ticker: string, cents: number | null, at?: number, has_page = true) => ({ ticker, title: ticker, subtitle: "", topic: "sports", price_cents: cents, ask_cents: cents, yes_bid_cents: null, volume: 1,
    closes_at: null, starts_at: null, url: "https://kalshi.com", venue: "kalshi" as const, ...(at === undefined ? {} : { at }), ...(has_page ? { has_page: true as const } : {}) });
  it("take Kalshi's price now, to its own digit; a bet we have no page for is not asked for", async () => {
    answer = async (id) => market(id, 0.525, 160);
    const list = [krow("A", 60, 100), krow("B", 70), krow("C", 80, 100, false)];
    const { result } = renderHook(() => useLiveKalshiRows(list));
    expect(result.current).toBe(list);
    await pass(LIST_LOOK_MS);
    expect(asked).toEqual(["kalshi:A", "kalshi:B"]);
    expect(result.current.map((r) => [r.ask_cents, r.price_cents])).toEqual([[52.5, 52.5], [52.5, 52.5], [80, 80]]);
  });
  it("an answer older than the row, or nobody selling, changes nothing", async () => {
    answer = async (id) => (id === "kalshi:A" ? market(id, 0.9, 50) : market(id, 1));
    const { result } = renderHook(() => useLiveKalshiRows([krow("A", 60, 100), krow("B", 70, 100)]));
    await pass(LIST_LOOK_MS);
    expect(result.current.map((r) => r.ask_cents)).toEqual([60, 70]);
  });
});

describe("a long list (Show more, or 200 a page)", () => {   // Dec 28: everything after the 80th bet kept the price the list opened with
  const long = (n: number) => Array.from({ length: n }, (_, i) => row(`kalshi:N${i}`, 0.6, 100));

  it("150 bets: every one takes the newer price at the first look", async () => {
    answer = async (id) => market(id, 0.55, 160);
    const rows = long(50), more = long(150).slice(50);
    const { result } = renderHook(() => useLiveKalshi(rows, more));
    await pass(LIST_LOOK_MS);
    expect(asked).toHaveLength(150);
    expect(new Set([...asks(result.current.rows)!, ...asks(result.current.more)!])).toEqual(new Set([0.55]));
  });

  it("more than one look can ask about: the end of the list first, then the rest, and what was read stays", async () => {
    answer = async (id) => market(id, 0.55, 160);
    const rows = long(200);
    const { result } = renderHook(() => useLiveKalshi(rows, undefined));
    await pass(LIST_LOOK_MS);
    expect(asked).toEqual(rows.slice(40).map((r) => r.market.id));
    expect(asks(result.current.rows)!.filter((x) => x === 0.55)).toHaveLength(LOOK_MAX);
    await pass(LIST_LOOK_MS);
    expect(asked).toHaveLength(200);
    expect(asks(result.current.rows)!.every((x) => x === 0.55)).toBe(true);
  });

  it("every bet gets its turn, none twice in a round", () => {
    const ids = Array.from({ length: 401 }, (_, i) => `b${i}`), round = [0, 1, 2].flatMap((t) => inTurn(ids, t));
    expect(round).toHaveLength(401);
    expect(new Set(round).size).toBe(401);
    expect(inTurn(ids, 3)).toEqual(inTurn(ids, 0));
  });
});
