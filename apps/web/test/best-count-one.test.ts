// M7: meta.tiers.best (what noPicks / honestList read) is the one Best bets count, not the engine's pre-filter count.
import { describe, expect, it } from "vitest";
import { bestBetsCount } from "@/lib/data/counts";
import { buildStore, loadRaw } from "@/lib/data/store";
import { noPicks } from "@/lib/zeroPicks";

const raw = await loadRaw();

describe("meta.tiers.best is the one Best bets count", () => {
  it("equals bestBetsCount().total whatever the engine wrote", () => {
    const engine = { ...raw, markets: { ...raw.markets, meta: { ...raw.markets.meta, tiers: { best: 999, edge: 0 } } } };
    const s = buildStore(engine);
    expect(s.meta.tiers?.best).toBe(bestBetsCount(s).total);
    expect(s.meta.tiers?.best).not.toBe(999);
  });
  it("an engine count above zero with no bet on the list reads as no picks", () => {
    const flags = raw.flags.flags.map((f) => ({ ...f, closes_at: 1 }));   // every flag closed: none on the list
    const s = buildStore({ ...raw, flags: { ...raw.flags, flags }, markets: { ...raw.markets, meta: { ...raw.markets.meta, tiers: { best: 5, edge: 0 } } } });
    expect(bestBetsCount(s).total).toBe(0);
    expect(noPicks(s.meta)).toBe(true);
  });
  it("a scan with no tiers stays unknown", () => {
    const { tiers: _t, ...meta } = raw.markets.meta;
    expect(noPicks(buildStore({ ...raw, markets: { ...raw.markets, meta } }).meta)).toBe(false);
  });
});
