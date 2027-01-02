// Dec 22: Kalshi bets in My bets. Kalshi's published result grades them; the Polymarket path is untouched.
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/settle/route";
import { needsSettling, settlePatch, splitWorth } from "./journal";
import type { JournalEntry } from "@/lib/repo/types";
import { settleJournal, settleOne, settleTogether } from "./settle";

const kalshi = (market: Record<string, unknown> | null, status = 200) => {
  const f = vi.fn(async (_url: string) => new Response(JSON.stringify(market ? { market } : { error: "x" }), { status }));
  vi.stubGlobal("fetch", f);
  return f;
};
afterEach(() => vi.unstubAllGlobals());
const open = { resolved: false, winner_side_index: null };

describe("settleOne on a Kalshi bet", () => {
  it("a final Yes or No settles to its side, read from Kalshi's own market", async () => {
    const f = kalshi({ status: "finalized", result: "yes" });
    expect(await settleOne("kalshi:KXNBAGAME-26DEC22LALBOS-LAL")).toEqual({ resolved: true, winner_side_index: 0, closing_prices: [null, null] });
    expect(String(f.mock.calls[0]![0])).toBe("https://api.elections.kalshi.com/trade-api/v2/markets/KXNBAGAME-26DEC22LALBOS-LAL");
    kalshi({ status: "settled", result: "no" });
    expect(await settleOne("kalshi:KX-NO")).toMatchObject({ resolved: true, winner_side_index: 1 });
  });
  it("a parlay kept at Kalshi's price is Kalshi's market too (Dec 25: Polymarket was asked about it, so it stayed open for good)", async () => {
    const f = kalshi({ status: "finalized", result: "no" });
    expect(await settleOne("kalshi-KXMVESPORTS-S2026ABC-12F")).toEqual({ resolved: true, winner_side_index: 1, closing_prices: [null, null] });
    expect(String(f.mock.calls[0]![0])).toBe("https://api.elections.kalshi.com/trade-api/v2/markets/KXMVESPORTS-S2026ABC-12F");
  });
  it("open, only determined, no winner but no figure yet, or Kalshi down: not graded", async () => {
    kalshi({ status: "active", result: "" }); expect(await settleOne("kalshi:KX-A")).toMatchObject(open);
    kalshi({ status: "determined", result: "yes" }); expect(await settleOne("kalshi:KX-B")).toMatchObject(open);
    kalshi({ status: "finalized", result: "scalar" }); expect(await settleOne("kalshi:KX-C")).toMatchObject(open);
    kalshi({ status: "determined", result: "scalar", settlement_value_dollars: "0.3300" }); expect(await settleOne("kalshi:KX-E")).toMatchObject(open);
    kalshi(null, 429); expect(await settleOne("kalshi:KX-D")).toMatchObject(open);
  });
});

it("no winner (a called-off game): each side gets the part Kalshi paid, and the bet is done", async () => {
  kalshi({ status: "finalized", result: "scalar", settlement_value_dollars: "0.3300" });
  const s = await settleOne("kalshi:KXESOCCERGAME-CALLED-OFF");
  expect(s).toEqual({ resolved: true, winner_side_index: null, closing_prices: [null, null], yes_paid: 0.33 });
  const bet = (side_index: 0 | 1) => ({ market_id: "kalshi:K", side_index, price: 0.4, fee: 0.02, shares: 100, result: null, closing_price: null }) as unknown as JournalEntry;
  const yes = settlePatch(bet(0), s)!, no = settlePatch(bet(1), s)!;
  expect(yes.result).toBe("split");
  expect(yes.pnl_usd).toBeCloseTo(33 - 42);
  expect(no.pnl_usd).toBeCloseTo(67 - 42);
  // the amount corrected later: still the part Kalshi paid, not half
  expect(splitWorth({ ...bet(0), ...yes } as JournalEntry)).toBeCloseTo(0.33);
});

describe("POST /api/settle", () => {
  const post = (ids: string[]) => POST(new Request("http://localhost/api/settle", { method: "POST", headers: { origin: "http://localhost", host: "localhost", "content-type": "application/json" }, body: JSON.stringify({ ids }) }));
  it("takes Kalshi tickers beside Polymarket ids (one used to refuse the whole request), and still no path in an id", async () => {
    kalshi({ status: "finalized", result: "yes" });
    const res = await post(["kalshi:KXBTCD-26DEC2217-T95000.99"]);
    expect(res.status).toBe(200);
    expect((await res.json())["kalshi:KXBTCD-26DEC2217-T95000.99"]).toMatchObject({ resolved: true, winner_side_index: 0 });
    const upstream = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", upstream);
    const odd = await post(["kalshi:../x", "kalshi:..", "a:b"]);   // left out, never asked about (Dec 23: they refused the whole request)
    expect(await odd.json()).toEqual({});
    expect(upstream).not.toHaveBeenCalled();
  });
});

it("a graded Kalshi bet is done: it never gets a closing price, so it isn't asked about again", () => {
  expect(needsSettling({ market_id: "kalshi:K", result: "won", closing_price: null })).toBe(false);
  expect(needsSettling({ market_id: "kalshi:K", result: null, closing_price: null })).toBe(true);
  expect(needsSettling({ market_id: "kalshi-K", result: "won", closing_price: null })).toBe(false);
  expect(needsSettling({ market_id: "combo-1-2", result: null, closing_price: null })).toBe(false);   // never one market: nothing to ask
  expect(needsSettling({ market_id: "123", result: "won", closing_price: null })).toBe(true);
});

describe("many Kalshi bets (Dec 27: one request each, and past Kalshi's limit they waited a day)", () => {
  /** Kalshi with these results; `busy` first requests are refused. */
  const many = (result: (ticker: string) => string | null, busy = 0) => {
    let n = 0;
    const f = vi.fn(async (url: string) => {
      if (n++ < busy) return new Response("{}", { status: 429 });
      const u = new URL(url), list = u.searchParams.get("tickers")?.split(","), one = decodeURIComponent(u.pathname.split("/").pop()!);
      const m = (t: string) => ({ ticker: t, status: "finalized", result: result(t) });
      return Response.json(list ? { markets: list.filter((t) => result(t) !== null).map(m) } : { market: m(one) });
    });
    vi.stubGlobal("fetch", f);
    return f;
  };
  const ids = (name: string, n: number) => Array.from({ length: n }, (_, i) => `kalshi:KX${name}-${i}`);

  it("45 bets are 3 requests, and each has its own result", async () => {
    const f = many((t) => (t.endsWith("7") ? "no" : "yes")), list = ids("A", 45);
    expect((await settleTogether(list, 9_000)).size).toBe(0);
    expect(f).toHaveBeenCalledTimes(3);
    expect(await settleOne(list[7]!)).toMatchObject({ resolved: true, winner_side_index: 1 });
    expect(await settleOne(list[44]!)).toMatchObject({ resolved: true, winner_side_index: 0 });
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("too busy: asked again after a wait; still busy: the rest are left, and nobody asks one by one", async () => {
    const waits: number[] = [], wait = async (ms: number) => { waits.push(ms); };
    many(() => "yes", 2);
    expect((await settleTogether(ids("B", 20), 9_000, wait)).size).toBe(0);
    expect(waits).toEqual([1_000, 3_000]);
    const f = many(() => "yes", 99), list = ids("C", 60);
    expect([...await settleTogether(list, 9_000, wait)]).toEqual(list);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("one that is not in the answer is asked for by itself", async () => {
    const f = many((t) => (t === "KXD-1" ? null : "yes")), list = ids("D", 3);
    expect((await settleTogether(list, 9_000)).size).toBe(0);
    await settleOne("kalshi:KXD-1");
    expect(String(f.mock.calls.at(-1)![0])).toMatch(/\/markets\/KXD-1$/);
  });
  it("the daily job counts the ones Kalshi was too busy for as left, and grades the others", async () => {
    const rows = ["kalshi:KXE-1", "kalshi:KXE-2"].map((market_id, i) => ({ id: String(i), user_id: "u", market_id, side_index: 0, price: 0.5, shares: 10, fee: 0.02, result: null, closing_price: null }));
    const saved: unknown[] = [];
    const q: Record<string, unknown> = {};
    for (const k of ["select", "or", "order", "eq", "is"]) q[k] = () => q;
    q.range = async (from: number) => ({ data: from ? [] : rows, error: null });
    q.update = (p: unknown) => { saved.push(p); return q; };
    many(() => "yes");
    const r = await settleJournal({ from: () => q } as never, new Date(), settleOne, Date.now, async () => new Set(["kalshi:KXE-2"]));
    expect(r).toMatchObject({ markets: 2, updated: 1, left: 1 });
    expect(saved).toMatchObject([{ result: "won" }]);
  });
});
