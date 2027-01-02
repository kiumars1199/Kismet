// "Want a bigger payout?": the suggestion pays at least MIN_STEP times more, comes from the ranked Best bets list, and is null when nothing qualifies.
import { describe, expect, it } from "vitest";
import { buildStore, loadRaw } from "@/lib/data/store";
import { biggerPayout, MIN_STEP } from "@/lib/check/bigger";
import { paysOf } from "@/lib/filters/apply";
import { allRows } from "@/lib/topBets";
import { betQuote } from "@/lib/betFigures";
import { chanceOf } from "@/lib/ice-home";

describe("biggerPayout", () => {
  it("every flagged bet: the suggestion is another bet, pays more, and carries the list's own numbers", async () => {
    const store = buildStore(await loadRaw());
    const rows = allRows(store, { view: "flags", verdicts: ["worth it"] });
    expect(rows.length).toBeGreaterThan(0);
    let found = 0;
    for (const r of rows.slice(0, 40)) {
      const b = biggerPayout(store, r.market.id, r.side.side_index as 0 | 1);
      if (!b) continue;
      found++;
      expect(b.id).not.toBe(r.market.id);
      expect(b.pays).toBeGreaterThanOrEqual(paysOf(r.side)! * MIN_STEP - 1e-9);
      const row = rows.find((x) => x.market.id === b.id && x.side.side_index === b.side_index)!;
      expect(row).toBeTruthy();
      expect(b.chance).toBe(row.side.win_prob);
      expect(b.price).toBe(row.side.ask);
    }
    expect(found).toBeGreaterThan(0);
  });
  it("the suggestion is never from an unrelated topic: a weather bet under an NFL check (Jan 1)", async () => {
    const store = buildStore(await loadRaw());
    let found = 0;
    for (const m of [...store.flagsById.values()].slice(0, 400)) {
      for (const side of [0, 1] as const) {
        const b = biggerPayout(store, m.id, side);
        if (!b) continue;
        found++;
        const to = store.byId.get(b.id) ?? store.flagsById.get(b.id)!;
        expect(to.event_id === m.event_id || to.category === m.category, `${m.category} → ${to.category}`).toBe(true);
      }
    }
    expect(found).toBeGreaterThan(0);
  });
  it("an unknown market has no suggestion", async () => {
    expect(biggerPayout(buildStore(await loadRaw()), "no-such-market", 0)).toBeNull();
  });
  it("honest list: chance, price and payout all come from the same (US) quote", async () => {
    const raw = await loadRaw();
    const base = buildStore(raw);
    const store = { ...base, meta: { ...base.meta, tiers: { best: 0, edge: base.meta.tiers?.edge ?? 0 } } };
    let checked = 0, usRows = 0;
    for (const r of allRows(store, { view: "flags", strict_tier: true }).slice(0, 60)) {
      const b = biggerPayout(store, r.market.id, r.side.side_index as 0 | 1);
      if (!b) continue;
      checked++;
      const m = store.byId.get(b.id) ?? store.flagsById.get(b.id)!;
      const s = m.sides.find((x) => x.side_index === b.side_index)!;
      const q = betQuote(m, s);
      if (q.venue === "us") usRows++;
      expect(b.price).toBe(q.ask);
      expect(b.pays).toBe(q.pays);
      expect(b.chance).toBe(chanceOf(m, s).p);
    }
    expect(checked).toBeGreaterThan(0);
    void usRows;
  });
  it("honest list: a bet that pays more only at its US quote is judged, priced and paid at that one quote", async () => {
    const base = buildStore(await loadRaw());
    const mk = (id: string, ask: number, us?: { ask: number }) => {
      const sd = (i: 0 | 1, a: number) => ({ side_index: i, outcome: i ? "No" : "Yes", ask: a, mid: a, fee: 0, win_prob: 0.5, win_prob_low: 0.4, edge: 0, edge_low: 0, roi_pct: 0, model_level: "niche", model_neff: 1, model_events: 1 });
      const sides = [sd(0, ask), sd(1, 1 - ask)];
      return {
        ...[...base.markets][0]!, id, event_id: `ev-${id}`, question: `Will ${id} win?`, market_type: "yes/no", tier: undefined, sides, best: sides[0],
        spread: 0.01, hours_to_close: 5, closes_at: base.meta.scanned_at + 5 * 3600, derived: { ...[...base.markets][0]!.derived, is_live: false },
        us: us ? { slug: id, url: "u", side: 0, ask: us.ask, fee: 0, edge: 0, roi_pct: 0 } : undefined, execution: undefined,
      } as unknown as (typeof base.markets)[number];
    };
    const cur = mk("cur", 0.8), big = mk("big", 0.7, { ask: 0.5 });
    const store = { ...base, meta: { ...base.meta, tiers: { best: 0, edge: 0 } }, markets: [cur, big], flags: [], byId: new Map([["cur", cur], ["big", big]]), flagsById: new Map() } as unknown as typeof base;
    const b = biggerPayout(store, "cur", 0);
    expect(b?.id).toBe("big");
    expect(b!.price).toBe(0.5);
    expect(b!.pays).toBeCloseTo(2, 6);

    // another sport for a sports bet, the same one first, and never the weather (niches are "nfl", "nba": only the category says both are sports)
    const as = (m: typeof cur, category: string, niche: string) => ({ ...m, category, niche }) as typeof cur;
    const under = (...list: (typeof cur)[]) => biggerPayout({ ...store, markets: list, byId: new Map(list.map((m) => [m.id, m])) }, "cur", 0)?.id;
    const nfl = as(cur, "sports", "nfl"), nba = as(mk("nba", 0.5), "sports", "nba"), rain = as(mk("rain", 0.6), "weather", "weather");
    expect(under(nfl, rain, nba)).toBe("nba");
    expect(under(nfl, rain, nba, as(mk("nfl2", 0.4), "sports", "nfl"))).toBe("nfl2");
    expect(under(nfl, rain)).toBeUndefined();
  });
});
