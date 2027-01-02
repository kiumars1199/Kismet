// Jan 2: a Kalshi link found through a Polymarket market's matched ticker stands for that market's best side. The check opened the
// first side whatever the link said: the Texans' link showed the Colts' chance and payout, and spent the day's free check on it.
import { describe, expect, it } from "vitest";
import { linkSide, parseLink } from "@/lib/check/parse-link";

const link = parseLink("https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou")!;

describe("the side a pasted link stands for", () => {
  it("a Kalshi link matched to the market's best side opens that side, first or second", () => {
    expect(link.venue).toBe("kalshi");
    expect(linkSide(link, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-HOU", best: { side_index: 1 } })).toBe(1);
    expect(linkSide(link, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-HOU", best: { side_index: 0 } })).toBe(0);
  });
  it("a market found another way keeps the first side, as before", () => {
    expect(linkSide(link, { best: { side_index: 1 } })).toBe(0);                                                  // no matched ticker
    expect(linkSide(link, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-IND", best: { side_index: 1 } })).toBe(0);   // another bet's ticker
    const poly = parseLink("https://polymarket.com/event/nfl-ind-hou-2026-11-20")!;
    expect(linkSide(poly, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-HOU", best: { side_index: 1 } })).toBe(0);
  });
});
