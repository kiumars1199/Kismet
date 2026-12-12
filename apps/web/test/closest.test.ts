// Never just "no bets" (owner, Dec 1 2026): components/screener/Closest.tsx's fallback plan, run against the fixtures.
import { describe, expect, it } from "vitest";
import { closestPlan, rangeWords } from "@/components/screener/Closest";
import { getStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { defaultState } from "@/lib/filters/state";

const flags = (o: object) => ({ ...defaultState(), view: "flags" as const, ...o });
const firstHit = async (s: ReturnType<typeof flags>) => {
  const store = await getStore();
  for (const step of closestPlan(s)) {
    const rows = step.states.flatMap((x) => apply(store, x).rows);
    if (rows.length) return { kind: step.kind, rows };
  }
  return null;
};

describe("closest games when no best bet matches", () => {
  it("sports at 2–3x: no best bet, but games that pay 2–3x exist, so those show", async () => {
    const s = flags({ categories: ["sports"], pays_min: 2, pays_max: 3 });
    expect(apply(await getStore(), s).total).toBe(0);
    const hit = (await firstHit(s))!;
    expect(hit.kind).toBe("fits");
    for (const r of hit.rows) {
      expect(r.market.category).toBe("sports");
      expect(1 / r.side.ask).toBeGreaterThanOrEqual(2);
      expect(1 / r.side.ask).toBeLessThan(3);
    }
  });

  it("weather at 2–3x: nothing pays 2–3x, so the nearest payouts on each side show, still weather", async () => {
    const hit = (await firstHit(flags({ categories: ["weather"], pays_min: 2, pays_max: 3 })))!;
    expect(hit.kind).toBe("nearest");
    expect(hit.rows.length).toBeGreaterThan(0);
    for (const r of hit.rows) expect(r.market.category).toBe("weather");
  });

  it("asks the same filters over every game, at most 5, best price first", () => {
    const [fits] = closestPlan(flags({ categories: ["sports"], closes_within_h: 24 }));
    expect(fits!.states[0]).toMatchObject({ view: "markets", categories: ["sports"], closes_within_h: 24, page_size: 5, group_by_event: false, verdicts: undefined });
    expect(closestPlan(flags({}))).toHaveLength(1);   // no payout range: nothing to widen
  });

  it("names the range in words", () => {
    expect(rangeWords(2, 3)).toBe("2–3x");
    expect(rangeWords(5)).toBe("5x or more");
  });
});
