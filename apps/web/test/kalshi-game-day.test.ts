// Marc, Dec 8: "Soccer" + "closes today" showed nothing on a Champions League night. Kalshi keeps a game's market open for days after the
// game (close_time is a settlement deadline), so a Kalshi row's closes_at (the Date filter, the day on the card) is the game's start when known.
import { describe, expect, it } from "vitest";
import { kalshiBetMarket } from "@/lib/data/kalshi-home";
import type { KalshiIndexFile } from "@/lib/types";

const SCAN = 1795111601;
type Tuple = KalshiIndexFile["rows"][number];
const row = (start: number | null, close = SCAN + 14 * 86_400): Tuple =>
  ["KXUCLGAME-26DEC08ARSBAY-ARS", "Arsenal vs Bayern", "Arsenal", "sports.soccer", "KXUCLGAME", 55, 57, 56, 5000, close, start] as Tuple;

describe("a Kalshi game's day is its start, not Kalshi's settlement deadline", () => {
  it("closes_at is the start when the crawl knows it", () => {
    const m = kalshiBetMarket(row(SCAN + 5 * 3600), new Map(), SCAN)!;
    expect(m.closes_at).toBe(SCAN + 5 * 3600);
    expect(m.hours_to_close).toBeCloseTo(5);
  });
  it("no start (or a start after the close) keeps Kalshi's close", () => {
    expect(kalshiBetMarket(row(null), new Map(), SCAN)!.closes_at).toBe(SCAN + 14 * 86_400);
    expect(kalshiBetMarket(row(SCAN + 20 * 86_400, SCAN + 86_400), new Map(), SCAN)!.closes_at).toBe(SCAN + 86_400);
  });
});
