import { describe, expect, it } from "vitest";
import { sportLabel } from "@/lib/ice-home";
import type { Market } from "@/lib/types";

const label = (ticker: string | undefined, tags = ["sports", "other"]) =>
  sportLabel({ category: "sports", niche: tags[1], tags, question: "A vs B", event: "A vs B", market_type: "yes/no", kalshi_ticker: ticker } as unknown as Market);

describe("the sport on a bet that has no topic of its own (Dec 29: darts and table tennis said only \"Sports\")", () => {
  it.each([
    ["KXDARTSMATCH-26DEC30LITDEK-LIT", "Darts"], ["KXTTELITEMATCH-26DEC30AB-A", "Table tennis"], ["KXRUGBYNRLMATCH-26DEC30AB-A", "Rugby"],
    ["KXSIXNATIONSMATCH-27FEB06AB-A", "Rugby"], ["KXNLLGAME-26DEC30AB-A", "Lacrosse"], ["KXFIVBWMATCH-26DEC30AB-A", "Volleyball"],
    ["KXWNBAGAME-27MAY20AB-A", "WNBA"], ["KXEUROLEAGUEGAME-26DEC30AB-A", "Basketball"], ["KXFIBAECUPTOTAL-26DEC30AB-150", "Basketball"],
    ["KXCFLGAME-27JUN10AB-A", "Football"], ["KXNASCARRACE-27FEB14-X", "NASCAR"], ["KXCHESSMATCH-26DEC30-X", "Chess"],
  ])("%s is %s", (ticker, name) => expect(label(ticker)).toBe(name));

  it("says \"Other sports\" when the series doesn't tell, and for a Polymarket bet", () => {
    expect(label("KXSUMOWIN-27JAN-X")).toBe("Other sports");
    expect(label(undefined)).toBe("Other sports");
  });

  it("keeps a sport that has its topic", () => {
    expect(label("KXNBAGAME-26DEC30AB-A", ["sports", "nba"])).toBe("NBA");
  });
});
