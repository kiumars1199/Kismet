// Dec 24: a Kalshi parlay could not be checked; the parlay checker knew Polymarket bets only.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const { kalshiLegOf } = await import("@/lib/check/kalshi-leg");
import { checkCombo, legLine, type ComboLeg } from "@/lib/check/combo";
import { legChanceWords, legOf, requoteLeg } from "@/lib/combos";
import { parlayGapLine } from "@/lib/kalshiChance";
import { comboUrl, parseLegsParam } from "@/lib/check/comboLegs";
import { kalshiSide } from "@/lib/data/kalshi-home";
import { kalshiFee } from "@/lib/kalshiId";
import type { Market, SideFair } from "@/lib/types";

const game = (series: string, code: string, question: string, team: string, ask: number, fair?: number, other: number | null = null): Market => {
  const t = `${series}-${code}-A`, f = fair === undefined ? undefined : ({ prob: fair, books: 3, at: 1 } as SideFair);
  const sides = [kalshiSide(0, team, ask, f, t, "https://kalshi.com/x", 1), kalshiSide(1, `Not ${team}`, other, undefined, t, "https://kalshi.com/x", 1)];
  return { id: `kalshi:${t}`, question, event: question, event_id: `kalshi:${series}-${code}`, category: "sports", niche: "nba", sides, best: sides[0] } as unknown as Market;
};
const den = game("KXNBAGAME", "26DEC24SACDEN", "Sacramento at Denver", "Denver", 0.7, undefined, 0.32);   // buyers offer 68%
const denTotal = game("KXNBATOTAL", "26DEC24SACDEN", "Sacramento at Denver: Total Points", "Over 220.5 points scored", 0.5);
const bos = game("KXNBAGAME", "26DEC24LALBOS", "Los Angeles L at Boston", "Boston", 0.6, 0.65);
const leg = (m: Market): ComboLeg => {
  const k = kalshiLegOf(m, 0)!;
  return { key: `${m.id}:0`, marketId: m.id, side: 0, question: k.lookup.market.question, outcome: k.lookup.outcome, eventId: k.lookup.market.event_id, event: k.lookup.market.event, base: k.base };
};

describe("a Kalshi bet in the parlay checker", () => {
  it("is named in plain words at Kalshi's price, its chance the sportsbooks' where matched, and carries no sample", () => {
    const d = kalshiLegOf(den, 0)!, b = kalshiLegOf(bos, 0)!;
    expect(d.lookup.market.question).toBe("Denver to beat Sacramento");
    expect(d.lookup.price).toBe(0.7);
    expect(d.base).toMatchObject({ winProb: 0.7, n: null, ask: 0.7, fee: kalshiFee(0.7) });
    expect(b.base.winProb).toBe(0.65);
    expect([d.basis, b.basis]).toEqual(["Kalshi's own price", "from the sportsbooks' odds"]);
    expect(JSON.stringify(d.lookup)).not.toMatch(/winProb|edge|score/);   // a lookup is not a check
    expect(legLine({ outcome: "Denver", price: 0.7, marketId: den.id }, d.base)).toBe("70% chance · pays 1.40x");
    expect(legLine({ outcome: "Denver", price: 0.7, marketId: den.id })).toBe("Kalshi price 70%");
    expect(legLine({ outcome: "Boston", price: 0.6, marketId: bos.id }, b.base)).toMatch(/^Kalshi price 60% · 65% chance · pays 1\.\d\dx$/);
  });
  it("a side nobody sells is not a bet", () => expect(kalshiLegOf(bos, 1)).toBeNull());
  it("a price nobody buys at is not called a chance, and the parlay says what that means (Jan 1)", () => {
    const fed = game("KXFED", "27DEC", "Fed funds rate", "Above 5.50%", 0.4), b = kalshiLegOf(fed, 0)!;
    expect(legLine({ outcome: "Above 5.50%", price: 0.4, marketId: fed.id }, b.base)).toBe("Kalshi price 40% · pays 2.40x");
    expect(parlayGapLine([{ title: "Denver", gap: kalshiLegOf(den, 0)!.base.gap }])).toBeNull();
    expect(parlayGapLine([{ title: "Denver" }, { title: "Fed", gap: b.base.gap }]))
      .toBe("“Fed”: Nobody is offering to buy this right now. 40% is only what sellers ask, so the real chance may be much lower. That makes the parlay's real chance lower too.");
    const mine = legOf(fed, fed.sides[0]!);
    expect(legChanceWords(mine)).toBe("Kalshi price 40%");
    const back = { ...fed, sides: [fed.sides[0]!, { ...fed.sides[1]!, ask: 0.61, xvenue: fed.sides[0]!.xvenue }] } as Market;   // buyers are back at 39%
    const now = requoteLeg(mine, back, back.sides[0]!);
    expect(now).not.toHaveProperty("gap");
    expect(legChanceWords(now)).toBe("40% chance");
  });
  it("the parlay has a chance and a payout, and no score", () => {
    const c = checkCombo([leg(den), leg(bos)]);
    expect(c.numbers!.chance).toBeCloseTo(0.7 * 0.65, 10);
    expect(c.numbers!.multiplier).toBeCloseTo(1 / ((0.7 + kalshiFee(0.7)) * (0.6 + kalshiFee(0.6))), 6);
    expect(c.numbers!.score).toBeNull();
    expect(c.sameEvent).toEqual([]);
  });
  it("the winner and the total of one game are the same game, though Kalshi files them as two events", () => {
    expect(checkCombo([leg(den), leg(denTotal)]).sameEvent.length).toBeGreaterThan(0);
  });
  it("its id survives the link (it has a colon of its own)", () => {
    const refs = [{ m: den.id, side: 0 as const }, { m: "123", side: 1 as const }];
    expect(parseLegsParam(new URL(`https://x${comboUrl(refs, true)}`).searchParams.get("legs"))).toEqual(refs);
    expect(parseLegsParam(den.id)).toEqual([{ m: den.id, side: 0 }]);
    expect(parseLegsParam("1:0:1,evil:1:x")).toEqual([]);
  });
});
