// Jan 2: a second tap on Paste puts the same link in the box twice with nothing between. It read as one long address that goes
// nowhere: "We couldn't find an open bet at that link."
import { describe, expect, it } from "vitest";
import { linkIn, parseLink, venueLinks } from "@/lib/check/parse-link";

const K = "https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou";
const P = "https://polymarket.com/event/nfl-ind-hou-2026-11-20";

describe("the same link twice with no space", () => {
  it.each([K, P, `${P}?tid=123`])("%s is read as that one link", (l) => {
    expect(venueLinks(l + l)).toHaveLength(1);
    expect(parseLink(l + l)).toEqual(parseLink(l));
  });
  it("two different links glued are still two (and get 'more than one link', not a wrong bet)", () => {
    expect(venueLinks(K + P)).toHaveLength(2);
    expect(parseLink(K + P)).toBeNull();
  });
});

describe("everything else as before", () => {
  it("one link, with or without its scheme or the text around it", () => {
    expect(linkIn(K)).toBe(K);
    expect(linkIn("kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou")).toBe("kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou");
    expect(linkIn(`Check this out ${P} now`)).toBe(P);
    expect(linkIn("lakers")).toBe("lakers");
  });
  it("an address that is not a venue's, with another inside it, stays as typed", () => {
    expect(linkIn("example.com/?u=https://x.y/z")).toBe("example.com/?u=https://x.y/z");
  });
  // review, Jan 2: a first version split these in two and answered "That's more than one link"
  it("a venue link carrying ANOTHER VENUE's link in its tail is still that one link", () => {
    expect(venueLinks(`${K}?ref=${P}`)).toHaveLength(1);
    expect(parseLink(`${K}?ref=${P}`)).toEqual(parseLink(K));
    expect(venueLinks("https://kismetodds.com/check?m=abc&next=https://kismetodds.com/check?m=def")).toHaveLength(1);
    expect(parseLink(`${P}#${K}`)).toEqual(parseLink(P));
  });
  it("a venue link carrying another address in its tail is still that one link", () => {
    expect(parseLink(`${P}?ref=https://t.co/abc`)).toEqual(parseLink(P));
  });
});
