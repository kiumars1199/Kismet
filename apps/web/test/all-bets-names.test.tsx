// @vitest-environment jsdom
// Dec 24: a card headed "Spread: FC Barcelona (-1.5)" was a bet on Mallorca. All bets names the bet itself, as Today does; the venue's question is the hover text.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fullTitle } from "@/lib/card";

describe("All bets names the side you would bet on", () => {
  it("a spread bought on the other team names that team", () => {
    const m = { question: "Spread: Lakers (-10.5)", event: "Hornets vs. Lakers", category: "sports", niche: "nba", market_type: "spreads" };
    expect(fullTitle(m as never, { outcome: "Hornets", side_index: 1 } as never)).toBe("Hornets to win, or lose by 10 or less (vs Lakers)");
  });
  it("the card and the table use it", () => {
    for (const f of ["components/market/MarketCard.tsx", "components/screener/MarketTable.tsx"]) {
      const s = readFileSync(f, "utf8");
      expect(s, f).toMatch(/fullTitle\(/);
      expect(s, f).not.toMatch(/^\s*\{(r\.market|m)\.question\}\s*$/m);
    }
  });
});

describe("wins about", () => {
  it("never reads \"about over\"", async () => {
    const { winsAbout, winsPhrase } = await import("@/lib/format");
    expect(winsPhrase(winsAbout(0.95))).toBe("wins over 9 in 10");
    expect(winsPhrase(winsAbout(0.7))).toBe("wins about 7 in 10");
  });
});
