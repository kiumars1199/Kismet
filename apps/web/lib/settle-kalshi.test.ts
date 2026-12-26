// Dec 22: Kalshi bets in My bets. Kalshi's published result grades them; the Polymarket path is untouched.
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/settle/route";
import { needsSettling, settlePatch, splitWorth } from "./journal";
import type { JournalEntry } from "@/lib/repo/types";
import { settleOne } from "./settle";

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
