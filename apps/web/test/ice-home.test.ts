// UI v2 home: payout ranges, the default view and the figures a row prints (lib/ice-home.ts).
import { describe, expect, it } from "vitest";
import { defaultState } from "@/lib/filters/state";
import { parse, serialize } from "@/lib/filters/url";
import { BY_CHANCE, BY_PAYOUT, chanceOf, shownChance, HOME_DEFAULTS, HOME_DEFAULT_KEYS, ownsHome, RANGES, byPayout, rangeOf, rangePatch, rowFigures, sportChips, wholePct } from "@/lib/ice-home";
import type { Market, Side } from "@/lib/types";

const side = (o: Partial<Side> = {}): Side => ({ side_index: 0, outcome: "Yes", ask: 0.71, mid: 0.7, fee: 0.01, win_prob: 0.81, win_prob_low: 0.7, edge: 0.09, edge_low: 0.05, roi_pct: 12, model_level: "niche", model_neff: 120, model_events: 40, ...o });
const mkt = { us: null, best: 0 } as unknown as Market;

describe("payout ranges", () => {
  it("a tab's patch is read back as that tab, and sorts by chance", () => {
    for (const r of RANGES) {
      const f = { ...defaultState(), ...rangePatch(r) };
      expect(rangeOf(f)?.key).toBe(r.key);
      expect(f.sort).toEqual(BY_CHANCE);
    }
  });
  it("the ranges are contiguous and the last is open", () => {
    expect(RANGES.map((r) => [r.min, r.max])).toEqual([[1.1, 1.5], [1.5, 3], [3, undefined]]);
  });
  it("the URL round-trips a range (x0/x1) and the by-payout sort without a range", () => {
    const f = parse(serialize({ ...defaultState(), ...rangePatch(RANGES[1]) }));
    expect(rangeOf(f)?.key).toBe("mid");
    const g = parse(serialize({ ...defaultState(), sort: BY_PAYOUT }));
    expect(byPayout(g)).toBe(true);
    expect(rangeOf(g)).toBeUndefined();
    expect(HOME_DEFAULT_KEYS.some((k) => serialize({ ...defaultState(), sort: BY_PAYOUT }).has(k))).toBe(true);   // so the defaults never re-apply
  });
  it("the saved topics alone (onboarding's fav=1&t=…) leave the payout-preference range in place; a range, sort, search or hand-picked topic don't", () => {
    const own = (q: string) => ownsHome(new URLSearchParams(q));
    expect(own("")).toBe(false);
    expect(own("view=flags&fav=1&t=sports.nfl")).toBe(false);
    expect(own("view=flags&fav=1")).toBe(false);
    expect(own("m=123&side=0")).toBe(false);
    for (const q of ["x0=1.5", "s=pays.desc", "q=lakers", "c=sports", "t=sports.nfl", "fav=0&t=sports.nfl", "fav=1&t=sports.nfl&x0=3"]) expect(own(q), q).toBe(true);
  });
  it("the default opens on the first range, highest chance first", () => {
    expect(rangeOf({ pays_min: HOME_DEFAULTS.pays_min, pays_max: HOME_DEFAULTS.pays_max })?.key).toBe("safer");
    expect(HOME_DEFAULTS.sort).toEqual(BY_CHANCE);
  });
});

describe("row figures", () => {
  it("chance, price and payout are whole percents and a multiplier, never cents", () => {
    const f = rowFigures(mkt, side());
    expect(f.chance).toBe("81%");
    expect(f.price).toBe("71%");
    expect(f.pays).toBe("1.39x");   // 1 / (0.71 + 0.01)
    expect(`${f.chance}${f.price}${f.pays}`).not.toMatch(/¢|\$/);
  });
  it("extremes stay honest", () => {
    expect(wholePct(0.001)).toBe("<1%");
    expect(wholePct(0.999)).toBe(">99%");
    expect(wholePct(null)).toBe("—");
  });
});

describe("sport chips", () => {
  it("biggest sports first, no empty or Other topics, Crypto last", () => {
    const chips = sportChips({
      topics: { "sports.nfl": 5, "sports.nba": 9, "sports.soccer": 12, "sports.soccer.premier-league": 4, "sports.other": 8, "sports.nhl": 0 },
      categories: { crypto: 3 },
    });
    expect(chips.map((c) => c.id)).toEqual(["sports.soccer", "sports.nba", "sports.nfl", "crypto"]);
  });
  it("no facets, no chips", () => expect(sportChips(undefined)).toEqual([]));
});

describe("chanceOf (M2a)", () => {
  it("is the sharp books' chance when the side has one", () => {
    expect(chanceOf(mkt, side({ fair: { prob: 0.72, source: "sharp", books: 3, at: 1 } }))).toEqual({ p: 0.72, basis: "sharp" });
  });
  it("is the market's own chance after fees (price + fee) without one", () => {
    const c = chanceOf(mkt, side({ ask: 0.7, fee: 0.01 }));
    expect(c.basis).toBe("market");
    expect(c.p).toBeCloseTo(0.71, 10);
  });
  it("shownChance still reads the model estimate", () => {
    expect(shownChance(side({ win_prob: 0.81, fair: { prob: 0.5, source: "sharp", books: 1, at: 1 } }))).toBe(0.81);
  });
});
