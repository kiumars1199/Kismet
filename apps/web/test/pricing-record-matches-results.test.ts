// Jan 2 (walk as a wary visitor): Pricing said "Live record: starts with the first logged bet." one tap from a Results page showing 64
// graded Kalshi games. It read as "there is no record". With no other live record, Pricing now shows those games in one line.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ENOUGH_GAMES } from "@/components/results/KalshiRecord";
import { ENOUGH_KALSHI_GAMES, kalshiGamesLine } from "@/lib/proof";

const since = Date.UTC(2026, 10, 9, 12) / 1000;
const file = (n: number, won: number | null = 0.72, said: number | null = 0.67, ret: number | null = 0.033) => ({ all: { n, won, said, ret }, meta: { since } });

describe("the Kalshi games record in one line", () => {
  it("says what Results says: how many won, what the price said, since when", () => {
    expect(kalshiGamesLine(file(64))).toBe("Kalshi games since Nov 9: 72% of 64 won; the price said 67%. Return +3.3% after the fee. Too few games to judge yet.");
  });
  it("drops the caution once there are enough games, by the same number Results uses", () => {
    expect(ENOUGH_KALSHI_GAMES).toBe(ENOUGH_GAMES);
    expect(kalshiGamesLine(file(ENOUGH_GAMES))).not.toContain("Too few");
    expect(kalshiGamesLine(file(ENOUGH_GAMES - 1))).toContain("Too few games to judge yet.");
  });
  it("nothing until a game is graded, or without a file", () => {
    for (const f of [null, undefined, file(0), file(5, null), file(5, 0.6, null), file(5, 0.6, 0.6, null), { all: { n: 5, won: 0.6, said: 0.6, ret: 0 }, meta: { since: null } }]) expect(kalshiGamesLine(f)).toBeNull();
  });
  it("a losing record says so beside the win share", () => {
    expect(kalshiGamesLine(file(300, 0.72, 0.67, -0.021))).toContain("Return −2.1% after the fee.");
  });
  it("describes the past: no promise, no advice", () => {
    expect(kalshiGamesLine(file(300))).not.toMatch(/will|should|guarantee|profit|beat/i);
  });
  it("Pricing uses it only when no other live record has settled, with Results one tap away", () => {
    const page = readFileSync("app/pricing/page.tsx", "utf8");
    expect(page).toContain("(proof?.settled ?? 0) === 0 ? kalshiGamesLine(games) : null");
    expect(page).toContain('<span data-testid="proof-summary" className="min-w-0 flex-1">{gamesLine ?? summary}</span>');
    expect(page).toMatch(/data-testid="proof-games"[\s\S]{0,120}href="\/results"/);
  });
});
