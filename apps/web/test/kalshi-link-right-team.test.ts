// Jan 2: a Kalshi link found through a Polymarket market's matched ticker stands for that market's best side. The check opened the
// first side whatever the link said: the Texans' link showed the Colts' chance and payout, and spent the day's free check on it.
import { describe, expect, it } from "vitest";
import { linkSide, parseLink } from "@/lib/check/parse-link";

const link = parseLink("https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou")!;

describe("the side a pasted link stands for", () => {
  it("a Kalshi link matched to the market's best side opens that side, first or second", () => {
    expect(link.venue).toBe("kalshi");
    expect(linkSide(link, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-HOU", best: { side_index: 1, outcome: "Texans" } })).toBe(1);
    expect(linkSide(link, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-HOU", best: { side_index: 0, outcome: "Colts" } })).toBe(0);
  });
  // review, Jan 2: on a Yes/No market whose best side is "No", the ticker's Yes is the OTHER side (engine/venues.py kalshi_price)
  it("a Yes/No market: the link is the ticker's Yes, whichever side is best", () => {
    const yesNo = parseLink("https://kalshi.com/markets/kxoscar/best-picture/kxoscar-27-anora")!;
    const t = "KXOSCAR-27-ANORA";
    expect(linkSide(yesNo, { kalshi_matched_ticker: t, best: { side_index: 1, outcome: "No" } })).toBe(0);    // sides [Yes, No], best No
    expect(linkSide(yesNo, { kalshi_matched_ticker: t, best: { side_index: 0, outcome: "Yes" } })).toBe(0);   // sides [Yes, No], best Yes
    expect(linkSide(yesNo, { kalshi_matched_ticker: t, best: { side_index: 0, outcome: "No" } })).toBe(1);    // sides [No, Yes], best No
    expect(linkSide(yesNo, { kalshi_matched_ticker: t, best: { side_index: 1, outcome: "Yes" } })).toBe(1);   // sides [No, Yes], best Yes
  });
  it("a market found another way keeps the first side, as before", () => {
    expect(linkSide(link, { best: { side_index: 1, outcome: "Texans" } })).toBe(0);                                                  // no matched ticker
    expect(linkSide(link, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-IND", best: { side_index: 1, outcome: "Texans" } })).toBe(0);   // another bet's ticker
    const poly = parseLink("https://polymarket.com/event/nfl-ind-hou-2026-11-20")!;
    expect(linkSide(poly, { kalshi_matched_ticker: "KXNFLGAME-26NOV20INDHOU-HOU", best: { side_index: 1, outcome: "Texans" } })).toBe(0);
  });
});
