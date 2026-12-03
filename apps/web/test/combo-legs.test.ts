// UI v2 Combos (review #194): a combo leg is a validated Best bet, and a combo's legs are in different games (gameKey, not the event id:
// Polymarket splits one match across events). The rule lives in lib/data/combos.ts allCombos, so /combos, /api/combos and the suggestions agree.
import { describe, expect, it } from "vitest";
import { browseCombos, comboCounts, suggestCombos } from "@/lib/data/combos";
import { gameKey } from "@/lib/data/parlays";
import { getStore } from "@/lib/data/store";
import { COMBO_TABS } from "@/lib/combo-tabs";

describe("combo legs", () => {
  it("every leg is a validated tier-best flag, and no two legs share a game", async () => {
    const store = await getStore();
    const groups = [...browseCombos(store, 2), ...suggestCombos(store)];
    expect(groups.flatMap((g) => g.combos).length).toBeGreaterThan(0);
    for (const c of groups.flatMap((g) => g.combos)) {
      const keys = c.items.map((l) => {
        const f = store.flagsById.get(l.market_id)!;
        expect(f, l.market_id).toBeTruthy();
        expect(f.tier, l.market_id).toBe("best");
        expect(f.validated, l.market_id).toBe(true);
        return gameKey(f);
      });
      expect(new Set(keys).size, keys.join(" ")).toBe(keys.length);
    }
  });

  it("a leg that isn't validated takes its combos with it (fails closed)", async () => {
    const store = await getStore();
    const leg = browseCombos(store, 2)[0]!.combos[0]!.items[0]!.market_id;
    const flags = store.flags.map((f) => (f.id === leg ? { ...f, validated: false } : f));
    const edited = { ...store, flags, flagsById: new Map(flags.map((f) => [f.id, f])) };
    for (const g of browseCombos(edited, 2)) for (const c of g.combos) expect(c.items.map((l) => l.market_id)).not.toContain(leg);
  });

  it("two markets of one match in different events are one game", () => {
    const a = { slug: "uefa-hun-nir-2026-11-17-draw", event_id: "100" };
    const b = { slug: "uefa-hun-nir-2026-11-17-exact-score-1-0", event_id: "200" };
    expect(gameKey(a)).toBe(gameKey(b));
  });

  it("tab counts are per bucket [min, max), over every combo (not a capped list)", async () => {
    const store = await getStore();
    const counts = comboCounts(store, COMBO_TABS.map((t) => ({ min: t.pays, max: t.max })));
    const listed = COMBO_TABS.map((t) => browseCombos(store, t.pays, t.max).reduce((n, g) => n + g.combos.length, 0));
    COMBO_TABS.forEach((_, i) => expect(counts[i]).toBeGreaterThanOrEqual(listed[i]!));
    const all = browseCombos(store, 2).length ? counts.reduce((a, b) => a + b, 0) : 0;
    expect(all).toBeGreaterThan(0);
  });
});
