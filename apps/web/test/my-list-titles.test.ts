// Dec 23: My list showed Polymarket's raw question ("Will … win on 2026-11-21?") where the card, My bets and Kalshi rows show the bet in plain words.
import { describe, expect, it } from "vitest";
import { isClosed, savedTitle } from "@/components/watch/MyList";
import { fullTitle } from "@/lib/card";
import type { StoreMarket } from "@/lib/api";
import markets from "./fixtures/markets.json";

const list = (markets as unknown as { markets: StoreMarket[] }).markets ?? (markets as unknown as StoreMarket[]);
const snap = (question: string, outcome: string | null) => ({ question, outcome });

describe("a saved bet's title", () => {
  it("is the same plain title its card uses, for either side", () => {
    expect(list.length).toBeGreaterThan(0);
    for (const m of list.slice(0, 200)) for (const side of [0, 1] as const)
      expect(savedTitle(false, m, m.sides[side], null, side)).toBe(fullTitle(m, m.sides[side]));
  });
  it("is read from what was saved once the bet is gone", () => {
    expect(savedTitle(false, null, null, snap("Will Arsenal FC win on 2026-11-21?", "Yes"), 0)).toBe("Arsenal to win");
    expect(savedTitle(false, null, null, snap("Lakers vs. Hornets", "Lakers"), 0)).toBe("Lakers to beat Hornets");
  });
  it("falls back to the question without a side, and says so when nothing is known", () => {
    expect(savedTitle(false, null, null, snap("Will Arsenal FC win on 2026-11-21?", null), 0)).toBe("Will Arsenal FC win on 2026-11-21?");
    expect(savedTitle(false, null, null, null, 0)).toBe("Market no longer listed");
  });
});

describe("a closed saved bet", () => {
  const now = 2_000_000_000_000, past = { closes_at: 1_999_999_999 }, soon = { closes_at: 2_000_000_100 };
  it("goes by the live closing time, else the saved one", () => {
    expect(isClosed("gone", past, now)).toBe(true);
    expect(isClosed("error", past, now)).toBe(true);
    expect(isClosed({ ...list[0]!, ...soon }, past, now)).toBe(false);   // moved to later
    expect(isClosed(undefined, soon, now)).toBe(false);
    expect(isClosed("gone", null, now)).toBe(false);   // nothing known
  });
});
