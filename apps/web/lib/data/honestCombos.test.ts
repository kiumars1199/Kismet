// M4: combos built from the honest list. Leg selection (no started games, ladders collapse, never two legs from one game),
// the chance all legs win (product of each leg's chance), the payout (product of each leg's payout after fees), the Kalshi
// extra-cost line (missing data, permission off) and the wording ban while nothing validates.
import { describe, expect, it } from "vitest";
import { chancePct } from "@/lib/chance";
import { aboutPct, basisLine, honestComboLine, honestExplain, kalshiExtraLine, kalshiExtraPct, kalshiLegSide, kalshiPricedLegs } from "@/lib/comboHonest";
import { comboX } from "@/lib/combos";
import { chanceOf } from "@/lib/ice-home";
import type { Side, StoreMarket } from "@/lib/types";
import { honestCombos, honestLegs, HONEST_PER_SIZE, sameGame } from "./honestCombos";
import { gameId, sameGameId } from "./gameId";
import { COMBO_TABS } from "@/lib/combo-tabs";
import { browseCombos, gateCombos, type ComboGroup } from "./combos";
import type { Store } from "./store";

const NOW = 1_800_000_000;
const side = (i: 0 | 1, outcome: string, ask: number, fair?: number): Side =>
  ({ side_index: i, outcome, ask, mid: ask - 0.005, fee: 0.01, win_prob: ask, win_prob_low: ask, edge: 0, edge_low: 0, roi_pct: 0, ...(fair !== undefined ? { fair: { prob: fair, source: "sharp", books: 3, at: NOW } } : {}) }) as Side;
let n = 0;
/** A two-sided market. `ask` is the first side's price; the second side takes the rest. */
const mk = (o: { slug?: string; event_id?: string; question?: string; hours?: number; ask?: number; fair?: number; spread?: number; live?: boolean; type?: string; category?: string; closes?: number } = {}): StoreMarket => {
  const id = String(++n);
  const ask = o.ask ?? 0.6;
  const sides = [side(0, "Yes", ask, o.fair), side(1, "No", Number((1 - ask + 0.02).toFixed(2)), o.fair === undefined ? undefined : 1 - o.fair)];
  return {
    id, question: o.question ?? `Team ${id} to win`, event: `Game ${o.event_id ?? id}`, event_id: o.event_id ?? `ev${id}`, slug: o.slug ?? `nfl-t${id}-u${id}-2026-12-04`,
    market_type: o.type ?? "moneyline", category: o.category ?? "sports", niche: "nfl", url: `https://example.test/${id}`, closes_at: o.closes ?? NOW + (o.hours ?? 5) * 3600, hours_to_close: o.hours ?? 5,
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
    const rungs = [95, 96, 97].map((k, i) => mk({ event_id: "btc", slug: "btc-2026-12-04", question: `Bitcoin above $${k},000`, ask: 0.9 - i * 0.2, type: "moneyline" }));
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

describe("one game, however its slug is written", () => {
  const a = mk({ event_id: "r1", slug: "nfl-ind-hou-2026-12-04", ask: 0.7 });
  const rev = mk({ event_id: "r2", slug: "nfl-hou-ind-2026-12-04", ask: 0.7 });
  const bare = mk({ event_id: "r3", slug: "nfl-ind-hou", ask: 0.65 });               // no date stem, same teams, same kickoff
  const other = mk({ event_id: "r4", slug: "nfl-dal-nyg-2026-12-04", ask: 0.7 });
  const legOf = (m: StoreMarket) => honestLegs([m], NOW)[0]!;
  it("reversed team order is the same game", () => {
    expect(sameGame(legOf(a), legOf(rev))).toBe(true);
    expect(legOf(a).game).toBe(legOf(rev).game);
    expect(sameGame(legOf(a), legOf(other))).toBe(false);
  });
  it("a slug with no date stem, the same teams and the same kickoff is the same game", () => {
    expect(sameGame(legOf(a), legOf(bare))).toBe(true);
    const later = mk({ event_id: "r5", slug: "nfl-ind-hou", ask: 0.65, closes: NOW + 5 * 3600 + 3600 });   // an hour later: another game
    expect(sameGame(legOf(a), legOf(later))).toBe(false);
  });
  it("no combo pairs them", () => {
    for (const g of honestCombos(honestLegs([a, rev, bare, other], NOW))) for (const c of g.combos) {
      const games = c.items.map((l) => l.game);
      expect(new Set(games).size).toBe(games.length);
      for (const x of c.items) for (const y of c.items) if (x !== y) expect(sameGame(x, y)).toBe(false);
    }
  });
});

describe("only sports game markets are legs", () => {
  it("leaves out crypto, finance, politics, weather, player props and period props", () => {
    const game = mk({ event_id: "k1", slug: "nfl-a-b-2026-12-04" });
    const others = [mk({ category: "crypto", event_id: "c1" }), mk({ category: "finance", event_id: "c2" }), mk({ category: "geopolitics", event_id: "c3" }),
      mk({ category: "weather", event_id: "c4" }), mk({ type: "props", event_id: "c5", slug: "nfl-c-d-2026-12-04" })];
    const got = ids([game, ...others]);
    expect(got).toContain(game.id);
    for (const m of others) expect(got).not.toContain(m.id);
  });
});

describe("non-finite and out-of-range numbers", () => {
  it("a NaN chance, a NaN price or a price of 1 or more is never a leg", () => {
    const nan = mk({ fair: NaN, ask: 0.6, event_id: "n1", slug: "nfl-n-1-2026-12-04" });
    const badAsk = mk({ ask: NaN, event_id: "n2", slug: "nfl-n-2-2026-12-04" });
    const one = mk({ ask: 1, event_id: "n3", slug: "nfl-n-3-2026-12-04" });
    for (const l of honestLegs([nan, badAsk, one], NOW)) {
      expect(Number.isFinite(l.p)).toBe(true);
      expect(l.ask).toBeLessThan(1);
    }
    expect(honestLegs([badAsk], NOW).filter((l) => l.side_index === 0)).toHaveLength(0);
    expect(honestLegs([one], NOW).filter((l) => l.side_index === 0)).toHaveLength(0);
  });
  it("every combo has a finite chance and payout", () => {
    const ms = Array.from({ length: 6 }, (_, i) => mk({ event_id: `f${i}`, slug: `nfl-f${i}-g${i}-2026-12-04`, ask: 0.5 + i * 0.05 }));
    for (const g of honestCombos(honestLegs(ms, NOW))) for (const c of g.combos) { expect(Number.isFinite(c.q_low)).toBe(true); expect(Number.isFinite(c.pays)).toBe(true); }
  });
  it("Kalshi's price at or above 100 cents, or a leg at or above $1, gives no extra-cost line", () => {
    expect(kalshiExtraPct(100, [{ ask: 0.5 }, { ask: 0.4 }])).toBeNull();
    expect(kalshiExtraPct(120, [{ ask: 0.5 }, { ask: 0.4 }])).toBeNull();
    expect(kalshiExtraPct(25, [{ ask: 1 }, { ask: 0.4 }])).toBeNull();
    expect(kalshiExtraPct(25, [{ ask: 1.2 }, { ask: 0.4 }])).toBeNull();
  });
});

describe("the list is capped per size", () => {
  it("keeps at most 500 pairs and 500 triples per payout tab, most likely first", () => {
    const ms = Array.from({ length: 40 }, (_, i) => mk({ event_id: `p${i}`, slug: `nfl-p${i}-q${i}-2026-12-04`, ask: 0.3 + (i % 20) * 0.03 }));
    const groups = honestCombos(honestLegs(ms, NOW));
    expect(HONEST_PER_SIZE).toBe(500);
    expect(groups.map((g) => g.size)).toEqual([2, 3]);
    for (const g of groups) {
      const per = COMBO_TABS.map((t) => g.combos.filter((c) => c.pays >= (t.pays === 2 ? 0 : t.pays) && c.pays < t.max).length);
      expect(Math.max(...per)).toBe(HONEST_PER_SIZE);
      for (const n of per) expect(n).toBeLessThanOrEqual(HONEST_PER_SIZE);
      expect(g.combos.map((c) => c.q_low)).toEqual([...g.combos.map((c) => c.q_low)].sort((a, b) => b - a));
    }
  });
});

describe("the cap is per payout tab", () => {
  it("keeps high-payout combos when hundreds of likelier low-payout ones exist", () => {
    const fav = Array.from({ length: 40 }, (_, i) => mk({ event_id: `f${i}`, slug: `nfl-f${i}-g${i}-2026-12-04`, ask: 0.8 }));
    const long = Array.from({ length: 6 }, (_, i) => mk({ event_id: `l${i}`, slug: `nba-l${i}-m${i}-2026-12-04`, ask: 0.32 }));
    const triples = honestCombos(honestLegs([...fav, ...long], NOW)).find((g) => g.size === 3)!.combos;
    expect(triples.filter((c) => c.pays < 3).length).toBe(HONEST_PER_SIZE);   // thousands of likelier ~2x triples exist
    expect(triples.some((c) => c.pays >= 10)).toBe(true);
  });
});

describe("gameId ignores words that aren't teams", () => {
  it("two simultaneous undated games sharing 'city', 'vs' or a line are different games", () => {
    const a = gameId({ slug: "epl-man-city-vs-ars", event_id: "a", closes_at: NOW });
    const b = gameId({ slug: "epl-lei-city-vs-che", event_id: "b", closes_at: NOW });
    const c = gameId({ slug: "nfl-kc-spread-home-3pt5", event_id: "c", closes_at: NOW });
    const d = gameId({ slug: "nfl-buf-spread-home-3pt5", event_id: "d", closes_at: NOW });
    expect(sameGameId(a, b)).toBe(false);
    expect(sameGameId(c, d)).toBe(false);
  });
});

describe("a Free response never carries an exact chance", () => {
  const ms = Array.from({ length: 6 }, (_, i) => mk({ event_id: `t${i}`, slug: `nfl-t${i}-u${i}-2026-12-04`, ask: 0.51 + i * 0.037, fair: 0.5137 + i * 0.0311 }));
  const groups: ComboGroup[] = honestCombos(honestLegs(ms, NOW)).map((g) => ({ size: g.size, combos: g.combos }));
  const on5 = (x: number) => Math.abs(x * 20 - Math.round(x * 20)) < 1e-9;
  for (const tier of ["free"] as const) {   // Pro and Premium have exact numbers (entitlements exact_edge); Free is the gated plan, and the only one a beta tester can be on without them
    it(`${tier}: p, q and q_low are floored to 5%, and there is no return band`, () => {
      const gated = gateCombos(groups, tier).groups;
      expect(gated.length).toBeGreaterThan(0);
      let seen = 0;
      for (const g of gated) for (const c of g.combos) {
        expect(c.ret_range).toBeUndefined();
        expect(c.ret).toBe(0);
        expect(on5(c.q) && on5(c.q_low)).toBe(true);
        for (const l of c.items as { p?: number; q: number; q_low: number }[]) { seen++; expect(on5(l.p!)).toBe(true); expect(on5(l.q) && on5(l.q_low)).toBe(true); }
      }
      expect(seen).toBeGreaterThan(0);
      expect(JSON.stringify(gated)).not.toMatch(/0\.5137|0\.5448/);
    });
  }
  it("a plan with exact numbers keeps them", () => {
    for (const tier of ["pro", "premium"] as const) {
      const first = gateCombos(groups, tier).groups[0]!.combos[0]!.items[0] as { p: number };
      expect(on5(first.p)).toBe(false);
    }
  });
});

describe("a combo whose leg has started drops out, though the list was built earlier", () => {
  it("browse at a later time loses the combos of a leg that is no longer open", () => {
    const ms = Array.from({ length: 4 }, (_, i) => mk({ event_id: `s${i}`, slug: `nfl-s${i}-v${i}-2026-12-04`, ask: 0.6, hours: 5 + i }));
    const meta = { tiers: { best: 0 }, scanned_at: NOW };
    const store = { meta, markets: ms, byId: new Map(ms.map((m) => [m.id, m])), backtest: {}, flags: [] } as unknown as Store;
    const all = () => browseCombos(store, 2 as never).flatMap((g) => g.combos);
    const before = all();
    expect(before.length).toBeGreaterThan(0);
    meta.scanned_at = NOW + 5 * 3600 + 60;   // the first game has started
    const after = all();
    expect(after.length).toBeLessThan(before.length);
    for (const c of after) expect(c.items.map((l) => l.market_id)).not.toContain(ms[0]!.id);
  });
});

describe("Kalshi: only legs priced on Kalshi, and a yes/no we can verify", () => {
  const leg = (o: object) => ({ ask: 0.5, url: "https://polymarket.com/event/x", kalshi_ticker: null, outcome: "Yes", side_index: 0 as const, ...o });
  it("a leg on Kalshi has a ticker and a Kalshi link", () => {
    expect(kalshiPricedLegs([leg({ kalshi_ticker: "KX-A", url: "https://kalshi.com/markets/kx-a" }), leg({ kalshi_ticker: "KX-B", url: "https://kalshi.com/markets/kx-b" })])).toBe(true);
    expect(kalshiPricedLegs([leg({ kalshi_ticker: "KX-A", url: "https://kalshi.com/markets/kx-a" }), leg({ kalshi_ticker: "KX-B" })])).toBe(false);   // a Polymarket price
    expect(kalshiPricedLegs([leg({ url: "https://kalshi.com/markets/kx-a" })])).toBe(false);
  });
  it("yes and no come from the outcome label, not the side index", () => {
    expect(kalshiLegSide(leg({ outcome: "Yes", side_index: 0 }))).toBe("yes");
    expect(kalshiLegSide(leg({ outcome: "No", side_index: 1 }))).toBe("no");
    expect(kalshiLegSide(leg({ outcome: "No", side_index: 0 }))).toBe("no");
    expect(kalshiLegSide(leg({ outcome: "Texans", side_index: 1 }))).toBeNull();
  });
});
