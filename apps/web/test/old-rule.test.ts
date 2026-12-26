// Model audit (#164, docs/03 "Dec 1"): a backtest (or the even_weeks run the store serves as the backtest) without the
// `tradable.of` marker is the old rule, scored before the leak fix. /results never headlines its returns.
import { describe, expect, it } from "vitest";
import { headlineBacktest } from "@/lib/data/model";
import { oldRule } from "@/lib/proof";
import { OLD_RULE_SENTENCE, ratedHigher, testHeadline } from "@/components/results/summary";
import type { BacktestFile } from "@/lib/types";

const run = (roi: number, t: number, tradable?: BacktestFile["tradable"]): BacktestFile => ({
  chosen_half_life_days: null, test_days: 7, folds: 1,
  results: { None: { taker: { flags: 400, events: 200, win_rate: 0.7, roi_pct: roi, t_stat: t }, folds: [{ start: 0, flags: 400 }] } },
  ...(tradable !== undefined ? { tradable } : {}),
} as unknown as BacktestFile);
const MARK = { rows: 1200, of: 9000 };

describe("oldRule", () => {
  it("is the old rule without tradable.of (absent, null, or of 0), the new rule with it", () => {
    expect(oldRule(run(5, 2.61))).toBe(true);
    expect(oldRule(run(5, 2.61, null))).toBe(true);
    expect(oldRule(run(5, 2.61, { rows: 0, of: 0 }))).toBe(true);
    expect(oldRule(null)).toBe(true);
    expect(oldRule(run(-1, -0.5, MARK))).toBe(false);
  });

  it("judges the run the store serves: an unmarked even_weeks run is old rule even when the file's top level is marked", () => {
    const served = headlineBacktest({ ...run(-1, -0.5, MARK), even_weeks: run(5.0, 2.61) });
    expect(served.concentrated).toBeDefined();   // even_weeks is what the site leads with
    expect(oldRule(served)).toBe(true);
    const marked = headlineBacktest({ ...run(-1, -0.5, MARK), even_weeks: run(2, 1, MARK) });
    expect(oldRule(marked)).toBe(false);
  });
});

describe("old-rule headlines", () => {
  const r = chosen(run(5.0, 2.61));
  function chosen(b: BacktestFile) { return b.results.None.taker; }

  it("the test card shows no return for an old-rule run, and the return for a marked one", () => {
    const old = testHeadline(r, null, true);
    expect(old).toEqual({ value: "Retesting", tone: "flat", sentence: OLD_RULE_SENTENCE });
    expect(JSON.stringify(old)).not.toMatch(/\+5|5\.0|2\.61|[+−-]\d/);
    expect(testHeadline(r, null, false).value).toMatch(/^\+5/);
  });

  it("the rating title claims nothing for an old-rule run", () => {
    const rising = [{ bets: 100, realized: 2 }, { bets: 100, realized: 3 }, { bets: 100, realized: 5 }];
    expect(ratedHigher(rising).title).toBe("Bets we rated higher did better");
    const old = ratedHigher(rising, true);
    expect(old.holds).toBe(false);
    expect(old.title).toBe("Did bets we rated higher do better?");
  });
});
