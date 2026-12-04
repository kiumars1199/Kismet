// M4: combos built from the honest list. Leg selection (no started games, ladders collapse, never two legs from one game),
// the chance all legs win (product of each leg's chance), the payout (product of each leg's payout after fees), the Kalshi
// extra-cost line (missing data, permission off) and the wording ban while nothing validates.
import { describe, expect, it } from "vitest";
import { chancePct } from "@/lib/chance";
import { aboutPct, basisLine, honestComboLine, honestExplain, kalshiExtraLine, kalshiExtraPct } from "@/lib/comboHonest";
import { comboX } from "@/lib/combos";
import { chanceOf } from "@/lib/ice-home";
import type { Side, StoreMarket } from "@/lib/types";
import { honestCombos, honestLegs, sameGame } from "./honestCombos";

const NOW = 1_800_000_000;
const side = (i: 0 | 1, outcome: string, ask: number, fair?: number): Side =>
  ({ side_index: i, outcome, ask, mid: ask - 0.005, fee: 0.01, win_prob: ask, win_prob_low: ask, edge: 0, edge_low: 0, roi_pct: 0, ...(fair !== undefined ? { fair: { prob: fair, source: "sharp", books: 3, at: NOW } } : {}) }) as Side;
let n = 0;
/** A two-sided market. `ask` is the first side's price; the second side takes the rest. */
const mk = (o: { slug?: string; event_id?: string; question?: string; hours?: number; ask?: number; fair?: number; spread?: number; live?: boolean; type?: string } = {}): StoreMarket => {
  const id = String(++n);
  const ask = o.ask ?? 0.6;
  const sides = [side(0, "Yes", ask, o.fair), side(1, "No", Number((1 - ask + 0.02).toFixed(2)), o.fair === undefined ? undefined : 1 - o.fair)];
  return {
    id, question: o.question ?? `Team ${id} to win`, event: `Game ${o.event_id ?? id}`, event_id: o.event_id ?? `ev${id}`, slug: o.slug ?? `nfl-t${id}-u${id}-2026-12-04`,
    market_type: o.type ?? "moneyline", category: "sports", niche: "nfl", url: `https://example.test/${id}`, closes_at: NOW + (o.hours ?? 5) * 3600, hours_to_close: o.hours ?? 5,
    spread: o.spread ?? 0.01, validated: false, sides, best: sides[0], derived: { is_live: !!o.live },
  } as unknown as StoreMarket;
};
const ids = (ms: StoreMarket[]) => honestLegs(ms, NOW).map((l) => l.market_id);

describe("honest combo legs", () => {
  it("drops started games, closed markets, wide spreads and bets that close after a day", () => {
    const ok = mk(), live = mk({ live: true }), late = mk({ hours: 30 }), wide = mk({ spread: 0.2 }), closed = { ...mk(), closes_at: NOW - 10 } as StoreMarket;
    const got = ids([ok, live, late, wide, closed]);
    expect(got).toContain(ok.id);
    for (const m of [live, late, wide, closed]) expect(got).not.toContain(m.id);
  });
  it("counts a strike ladder once, as its most likely rung", () => {
    const rungs = [95, 96, 97].map((k, i) => mk({ event_id: "btc", slug: "btc-2026-12-04", question: `Bitcoin above $${k},000`, ask: 0.9 - i * 0.2, type: "price" }));
    const got = honestLegs(rungs, NOW).filter((l) => rungs.some((r) => r.id === l.market_id) && l.side_index === 0);   // the Yes ladder (the No ladder is its own)
    expect(new Set(got.map((l) => l.market_id)).size).toBe(1);
    expect(got[0]!.market_id).toBe(rungs[0]!.id);
  });
  it("carries the chance the honest list shows and where it comes from", () => {
    const sharp = mk({ fair: 0.72, ask: 0.7 }), plain = mk({ ask: 0.5 });
    const legs = honestLegs([sharp, plain], NOW);
    const a = legs.find((l) => l.market_id === sharp.id && l.side_index === 0)!;
    expect(a).toMatchObject({ p: 0.72, basis: "sharp" });
    const b = legs.find((l) => l.market_id === plain.id)!;
    expect(b.basis).toBe("market");
    expect(b.p).toBeCloseTo(chanceOf(plain, plain.sides[b.side_index]!).p, 10);
  });
});

describe("honest combos: one game never twice", () => {
  const a1 = mk({ event_id: "g1", slug: "nfl-a-b-2026-12-04", ask: 0.8 });
  const a2 = mk({ event_id: "g1b", slug: "nfl-a-b-2026-12-04", question: "Total over 40", ask: 0.75 });   // same game, another event
  const a3 = mk({ event_id: "g1", slug: "nfl-a-b-x", question: "Exact score", ask: 0.7 });               // same event id
  const b = mk({ event_id: "g2", slug: "nfl-c-d-2026-12-04", ask: 0.7 });
  const c = mk({ event_id: "g3", slug: "nfl-e-f-2026-12-04", ask: 0.65 });
  it("leg selection keeps one leg per game in the pool for the same game", () => {
    const legs = honestLegs([a1, a2, a3], NOW);
    expect(new Set(legs.map((l) => l.game)).size).toBeLessThanOrEqual(2);
  });
  it("no combo holds two legs from one game (same game key or same event id)", () => {
    const legs = honestLegs([a1, a2, a3, b, c], NOW);
    expect(legs.length).toBeGreaterThan(3);
    const groups = honestCombos(legs);
    expect(groups.map((g) => g.size)).toEqual([2, 3]);
    for (const g of groups) for (const x of g.combos) {
      expect(x.items).toHaveLength(g.size);
      for (const p of x.items) for (const q of x.items) if (p !== q) expect(sameGame(p, q)).toBe(false);
    }
  });
  it("two legs of one game are refused even when handed in directly", () => {
    const legs = honestLegs([a1, b], NOW);
    const dup = { ...legs.find((l) => l.market_id === a1.id)!, market_id: "other", side_index: 1 as const };
    const groups = honestCombos([...legs.filter((l) => l.market_id === a1.id), dup, ...legs.filter((l) => l.market_id === b.id)]);
    for (const g of groups) for (const x of g.combos) expect(new Set(x.items.map((l) => l.game)).size).toBe(g.size);
  });
});

describe("honest combos: the numbers", () => {
  const ms = [mk({ fair: 0.7, ask: 0.66, event_id: "x1", slug: "a-1-2026-12-04" }), mk({ ask: 0.5, event_id: "x2", slug: "a-2-2026-12-04" }), mk({ fair: 0.55, ask: 0.5, event_id: "x3", slug: "a-3-2026-12-04" })];
  const groups = honestCombos(honestLegs(ms, NOW));
  const three = groups.find((g) => g.size === 3)!.combos;
  it("the chance all win is the product of each leg's chance; the payout is the product of each leg's payout after fees", () => {
    expect(three.length).toBeGreaterThan(0);
    for (const c of three) {
      expect(c.q_low).toBeCloseTo(c.items.reduce((a, l) => a * l.p, 1), 10);
      expect(c.q).toBeCloseTo(c.q_low, 10);
      expect(c.pays).toBeCloseTo(c.items.reduce((a, l) => a * (1 / (l.ask + l.fee)), 1), 10);
      expect(c.honest).toBe(true);
    }
  });
  it("is most likely first, and makes no return or edge claim", () => {
    for (const g of groups) {
      expect(g.combos.map((c) => c.q_low)).toEqual([...g.combos.map((c) => c.q_low)].sort((a, b) => b - a));
      for (const c of g.combos) { expect(c.ret).toBe(0); expect(c.has_edge).toBe(false); }
    }
  });
  it("shows a whole percent and a multiplier, never cents", () => {
    expect(aboutPct(0.1849)).toBe("About 18%");
    expect(aboutPct(0.001)).toBe("Under 1%");
    expect(comboX(5.4)).toBe("5.4x");
    expect(comboX(12.3)).toBe("12x");
    expect(honestComboLine(3, 0.18, 5.4)).toBe("All 3 legs win about 18% of the time. Pays 5.4x.");
    expect(honestComboLine(2, 0.3, 3.1)).toBe("Both legs win about 30% of the time. Pays 3.1x.");
  });
  it("says where each leg's chance comes from", () => {
    const c = three[0]!;
    expect(basisLine(c.items)).toMatch(/^(Sharp sportsbooks|Market price) \d+%( · (Sharp sportsbooks|Market price) \d+%){2}$/);
    expect(basisLine([{ p: 0.72, basis: "sharp", q_low: 0 }, { p: 0.65, basis: "market", q_low: 0 }])).toBe("Sharp sportsbooks 72% · Market price 65%");
  });
});

describe("Kalshi's extra cost", () => {
  const legs = [{ ask: 0.5 }, { ask: 0.4 }];   // together 20%
  it("is Kalshi's combo price over the legs' prices multiplied, in whole percent", () => {
    expect(kalshiExtraPct(25.2, legs)).toBe(26);
    expect(kalshiExtraLine({ enabled: true, askCents: 25.2, legs })).toBe("Kalshi's combo price takes about 26% more than the legs do");
    expect(kalshiExtraPct(30, [{ ask: 0.5 }, { ask: 0.4 }, { ask: 0.5 }])).toBe(200);
  });
  it("says less or the same when Kalshi is not dearer", () => {
    expect(kalshiExtraLine({ enabled: true, askCents: 15, legs })).toBe("Kalshi's combo price is about 25% less than the legs' own prices");
    expect(kalshiExtraLine({ enabled: true, askCents: 20, legs })).toBe("Kalshi's combo price is about the same as the legs' own prices");
  });
  it("shows nothing without Kalshi's price or a leg price", () => {
    for (const ask of [null, undefined, 0, NaN, 100]) expect(kalshiExtraLine({ enabled: true, askCents: ask as number, legs })).toBeNull();
    expect(kalshiExtraLine({ enabled: true, askCents: 25, legs: [{ ask: 0.5 }, { ask: 0 }] })).toBeNull();
    expect(kalshiExtraLine({ enabled: true, askCents: 25, legs: [{ ask: 0.5 }] })).toBeNull();
  });
  it("shows nothing when Kalshi's data permission is off", () => {
    expect(kalshiExtraLine({ enabled: false, askCents: 25.2, legs })).toBeNull();
  });
});

describe("wording while nothing validates", () => {
  const BANNED = [/\bbest bets?\b/i, /\btop picks?\b/i, /\bedges?\b/i, /\bvalues?\b/i, /\bworth it\b/i, /[★☆]|\bstars?\b/i];
  const ms = [mk({ fair: 0.7, ask: 0.66, event_id: "w1", slug: "a-1-2026-12-04" }), mk({ ask: 0.5, event_id: "w2", slug: "a-2-2026-12-04" }), mk({ fair: 0.6, ask: 0.5, event_id: "w3", slug: "a-3-2026-12-04" })];
  const groups = honestCombos(honestLegs(ms, NOW));
  it("no sentence about an honest combo uses a value word", () => {
    const text: string[] = [];
    for (const g of groups) for (const c of g.combos.slice(0, 5)) {
      const e = honestExplain(c.items, c.q_low, c.pays);
      text.push(honestComboLine(c.legs, c.q_low, c.pays), aboutPct(c.q_low), basisLine(c.items), e.chance, e.pays, chancePct(c.q_low), comboX(c.pays));
      text.push(kalshiExtraLine({ enabled: true, askCents: 30, legs: c.items }) ?? "");
    }
    expect(text.length).toBeGreaterThan(10);
    for (const t of text) for (const re of BANNED) expect(t.match(re)?.[0] ?? null, t).toBeNull();
  });
});
