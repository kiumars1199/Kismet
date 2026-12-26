// Dec 26: the Parlay page's list and its search showed the crawl's Kalshi price, minutes old. They show Kalshi's price right now, like Today.
import { afterEach, describe, expect, it, vi } from "vitest";
import { _setKalshiFetch } from "@/lib/data/kalshi-live";
import { parlayAtLivePrices, type ParlayBet } from "@/lib/data/parlayBets";
import { legPaysText } from "@/lib/parlay";

const bet = (ticker: string, ask: number, { side = 0, chance = ask, mult = 1 }: { side?: 0 | 1; chance?: number; mult?: number } = {}): ParlayBet => ({
  leg: { market_id: `kalshi:${ticker}`, side_index: side, question: ticker, outcome: "", event_id: ticker, event: "", url: "", kalshi_ticker: ticker, ask, fee: 0.07 * mult * ask * (1 - ask), q: chance, q_low: chance, v: 2 },
  title: ticker, game: ticker, sport: "NBA", closes_at: 2e9, kalshi: true,
});
const answer = (q: Record<string, [string, string]>) => {
  const f = vi.fn(async (_u: string | URL | Request) => new Response(JSON.stringify({ markets: Object.entries(q).map(([ticker, [yes_ask_dollars, no_ask_dollars]]) => ({ ticker, yes_ask_dollars, no_ask_dollars })) }), { status: 200 }));
  _setKalshiFetch(f as unknown as typeof fetch);
  return f;
};
afterEach(() => _setKalshiFetch(null));

describe("parlay bets at Kalshi's price now", () => {
  it("the side's own ask, the payout after the fee, and the chance that goes with it; asked for in one go", async () => {
    const f = answer({ A: ["0.6600", "0.3500"], B: ["0.3000", "0.7100"] });
    const [a, b] = await parlayAtLivePrices([bet("A", 0.6), bet("B", 0.75, { side: 1 })]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(a!.leg).toMatchObject({ ask: 0.66, q: 0.66, q_low: 0.66 });
    expect(legPaysText(a!.leg)).toBe("1.48x");   // 66% pays 1.48x on Kalshi (owner-verified, docs/03)
    expect(b!.leg.ask).toBe(0.71);
    expect(a!.leg.at).toBeGreaterThan(1_700_000_000);   // when it was read: a saved parlay never goes back to an older price
  });
  it("a sportsbook chance stays; the bet's own fee stays its own", async () => {
    answer({ A: ["0.6600", "0.3500"], FREE: ["0.5000", "0.5100"] });
    const [a, free] = await parlayAtLivePrices([bet("A", 0.6, { chance: 0.64 }), bet("FREE", 0.6, { mult: 0 })]);
    expect(a!.leg).toMatchObject({ ask: 0.66, q: 0.64, q_low: 0.64 });
    expect(free!.leg.fee).toBe(0);
    expect(legPaysText(free!.leg)).toBe("2.00x");
  });
  it("nobody selling, or a payout of next to nothing: it leaves; a bet Kalshi did not answer for stays as it was", async () => {
    answer({ GONE: ["1.0000", "0.0100"], TINY: ["0.9800", "0.0300"] });
    const kept = bet("KEPT", 0.6);
    expect(await parlayAtLivePrices([bet("GONE", 0.6), bet("TINY", 0.6), kept])).toEqual([kept]);
  });
  it("likeliest first again when the list asks for it; a search keeps its order", async () => {
    answer({ A: ["0.5500", "0.4600"], B: ["0.8000", "0.2100"] });
    const names = (x: ParlayBet[]) => x.map((b) => b.title);
    expect(names(await parlayAtLivePrices([bet("A", 0.7), bet("B", 0.6)], { sorted: true }))).toEqual(["B", "A"]);
    expect(names(await parlayAtLivePrices([bet("A", 0.7), bet("B", 0.6)]))).toEqual(["A", "B"]);
  });
  it("Kalshi down, over the visitor's limit, or a list of Polymarket bets: the list as it was", async () => {
    const list = [bet("A", 0.6)];
    _setKalshiFetch((async () => new Response("no", { status: 500 })) as unknown as typeof fetch);
    expect(await parlayAtLivePrices(list)).toBe(list);
    const f = answer({ A: ["0.6600", "0.3500"] });
    expect(await parlayAtLivePrices(list, { allow: async () => false })).toBe(list);
    const poly = [{ ...bet("A", 0.6), kalshi: false, leg: { ...bet("A", 0.6).leg, market_id: "0xabc" } }];
    expect(await parlayAtLivePrices(poly)).toBe(poly);
    expect(f).not.toHaveBeenCalled();
  });
});
