// M7 review: the empty-range auto-jump never runs with a bet drawer open (?m=), only once per page, and replaces history.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RANGES, rangeJumpTarget } from "@/lib/ice-home";

const base = { q: "", byPayout: false, zeroNow: true, on: RANGES[2], counts: [4, 2, 0], drawerOpen: false, jumpedAlready: false };

describe("rangeJumpTarget", () => {
  it("jumps from an empty range to the next one with bets", () => expect(rangeJumpTarget(base)?.key).toBe("safer"));
  it("does nothing with a bet drawer open (?m=)", () => expect(rangeJumpTarget({ ...base, drawerOpen: true })).toBeUndefined());
  it("does nothing after it already jumped once on this page (Back onto an empty range stays)", () => expect(rangeJumpTarget({ ...base, jumpedAlready: true })).toBeUndefined());
  it("does nothing in a search, on by-payout, while loading, or when the range has bets", () => {
    expect(rangeJumpTarget({ ...base, q: "nba" })).toBeUndefined();
    expect(rangeJumpTarget({ ...base, byPayout: true })).toBeUndefined();
    expect(rangeJumpTarget({ ...base, zeroNow: false })).toBeUndefined();
    expect(rangeJumpTarget({ ...base, counts: [4, 2, null] })).toBeUndefined();
    expect(rangeJumpTarget({ ...base, on: RANGES[0] })).toBeUndefined();
  });
});

it("BestBets applies the jump with replace, not a new history entry", () => {
  const src = readFileSync(join(__dirname, "../components/screener/BestBets.tsx"), "utf8");
  expect(src).toMatch(/set\(rangePatch\(jumpTo\), \{ replace: true \}\)/);
  expect(src).toMatch(/drawerOpen: sp\.has\("m"\)/);
});
