// M7: an empty payout range goes to the next range that has bets (nearest after it, wrapping), not always the first tab.
import { describe, expect, it } from "vitest";
import { RANGES, nextRangeWithBets } from "@/lib/ice-home";

const [safer, mid, big] = RANGES;

describe("nextRangeWithBets", () => {
  it("goes to the nearest range after the empty one that has bets", () => {
    expect(nextRangeWithBets(mid, [5, 0, 7])?.key).toBe("big");
    expect(nextRangeWithBets(safer, [0, 0, 7])?.key).toBe("big");
    expect(nextRangeWithBets(safer, [0, 4, 7])?.key).toBe("mid");
  });
  it("wraps to an earlier range when nothing is after it", () => {
    expect(nextRangeWithBets(big, [3, 4, 0])?.key).toBe("safer");
    expect(nextRangeWithBets(big, [0, 4, 0])?.key).toBe("mid");
  });
  it("never answers the range it is on, an empty one, or while counts are unknown", () => {
    expect(nextRangeWithBets(mid, [0, 0, 0])).toBeUndefined();
    expect(nextRangeWithBets(mid, [null, 0, null])).toBeUndefined();
    expect(nextRangeWithBets(mid, [4, 9, null])?.key).toBe("safer");
    expect(nextRangeWithBets(undefined, [0, 2, 3])?.key).toBe("mid");
  });
});
