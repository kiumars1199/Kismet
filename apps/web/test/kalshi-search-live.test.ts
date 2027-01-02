// Dec 26: search and /markets showed the crawl's Kalshi price, minutes old, while the bet's own page showed Kalshi's live one. Same price now.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";
import type { KalshiRow } from "@/lib/data/kalshi-index";

const quotes = (answer: (ticker: string, i: number) => object | null) => vi.fn(async (u: string | URL | Request) => {
  const want = new URL(String(u)).searchParams.get("tickers")!.split(",");
  return new Response(JSON.stringify({ markets: want.flatMap((ticker, i) => { const a = answer(ticker, i); return a ? [{ ticker, ...a }] : []; }) }), { status: 200 });
});

describe("Kalshi rows on /markets", () => {
  let off = () => {};
  afterEach(() => { vi.unstubAllEnvs(); off(); });
  const load = async (f: ReturnType<typeof quotes> | null) => {
    vi.resetModules();
    vi.stubEnv("DATA_CLOCK", "scan");
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    const live = await import("@/lib/data/kalshi-live");
    live._setKalshiFetch(f as unknown as typeof fetch | null);
    off = () => live._setKalshiFetch(null);
    const { GET } = await import("@/app/api/markets/route");
    return async (qs: string): Promise<KalshiRow[]> => {
      const res = await GET(new Request(`http://test/api/markets?${qs}`));
      expect(res.status).toBe(200);
      return ((await res.json()) as MarketsResponse).kalshi!.rows;
    };
  };

  it("carry Kalshi's price right now, asked for in one go", async () => {
    const f = quotes(() => ({ yes_ask_dollars: "0.5700", no_ask_dollars: "0.4400" }));
    const rows = await (await load(f))("ven=kalshi&t=sports.nfl");
    expect(rows.length).toBe(4);
    expect(rows.map((r) => [r.price_cents, r.ask_cents])).toEqual(rows.map(() => [57, 57]));   // exactly 57, not 56.99999999999999
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("the few under a word search too, sub-cent prices kept", async () => {
    const rows = await (await load(quotes(() => ({ yes_ask_dollars: "0.5250", no_ask_dollars: "0.4800" }))))("q=Jokic");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.ask_cents === 52.5 && r.price_cents === 52.5)).toBe(true);
  });

  it("a row Kalshi does not answer for keeps its price, order and place; Kalshi down changes nothing", async () => {
    const crawled = await (await load(null))("ven=kalshi&t=sports.nfl");
    const one = await (await load(quotes((_, i) => (i === 0 ? { yes_ask_dollars: "0.0300" } : null))))("ven=kalshi&t=sports.nfl");
    expect(one.map((r) => r.ticker)).toEqual(crawled.map((r) => r.ticker));
    expect(one[0]).toEqual({ ...crawled[0]!, ask_cents: 3, at: expect.any(Number), price_cents: 3 });
    expect(one.slice(1)).toEqual(crawled.slice(1));
    const down = await (await load(vi.fn(async () => new Response("no", { status: 500 }))))("ven=kalshi&t=sports.nfl");
    expect(down).toEqual(crawled);
  });

  it("a slow Kalshi never holds the list up: the crawled price after a moment, Kalshi's on the next look", async () => {
    const crawled = await (await load(null))("ven=kalshi&t=sports.nfl");
    const quick = quotes(() => ({ yes_ask_dollars: "0.5700", no_ask_dollars: "0.4400" }));
    const get = await load(vi.fn(async (u: string | URL | Request) => { await new Promise((r) => setTimeout(r, 1_500)); return quick(u); }) as unknown as typeof quick);
    const t0 = Date.now();
    expect(await get("ven=kalshi&t=sports.nfl")).toEqual(crawled);
    expect(Date.now() - t0).toBeLessThan(1_400);
    await new Promise((r) => setTimeout(r, 1_000));
    expect((await get("ven=kalshi&t=sports.nfl")).every((r) => r.ask_cents === 57)).toBe(true);
    expect(quick).toHaveBeenCalledTimes(1);
  });

  it("nobody selling right now: no payout, and the last trade as its price", async () => {
    const { rowAtAsk } = await import("@/lib/data/kalshi-index");
    const row = { price_cents: 62, ask_cents: 62 } as KalshiRow, t = (last: number | null) => ["T", "", "", "", "S", 60, 62, last, 1, null, null] as unknown as Parameters<typeof rowAtAsk>[1];
    expect(rowAtAsk(row, t(61), null)).toMatchObject({ ask_cents: null, price_cents: 61 });
    expect(rowAtAsk(row, t(null), null)).toMatchObject({ ask_cents: null, price_cents: null });
  });
});
