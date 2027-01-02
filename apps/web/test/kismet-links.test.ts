// Dec 24: a Kismet bet link (what our own Share button copies) pasted into a checker said "We can only read Kalshi and Polymarket links".
import { describe, expect, it } from "vitest";
import { comboUrl, parseLegsParam } from "@/lib/check/comboLegs";
import { kismetBet, kismetParlay, parseLink, unreadLinkText } from "@/lib/check/parse-link";

describe("kismetBet", () => {
  it.each([
    ["https://kismetodds.com/m/6654461?side=1", "6654461", 1],
    ["kismetodds.com/m/6654461", "6654461", 0],
    ["https://www.kismetodds.com/m/kalshi%3AKXNBAGAME-26DEC25LALDEN-LAL?side=0&ref=abc", "kalshi:KXNBAGAME-26DEC25LALDEN-LAL", 0],
    ["https://kismetodds.com/?m=us-abc.1&side=1", "us-abc.1", 1],
    ["https://kismetodds.com/check?m=6654461&side=0", "6654461", 0],
    ["Lakers to win https://kismetodds.com/m/6654461?side=1", "6654461", 1],   // a phone's share sheet adds the title
  ])("%s", (link, m, side) => {
    expect(kismetBet(link)).toEqual({ m, side });
    expect(unreadLinkText(link)).toBeNull();
  });
  it.each(["lakers", "", "https://kismetodds.com/results", "https://kismetodds.com.evil.com/m/1", "https://evil.com/m/1", "https://kismetodds.com/m/%E0%A4%A", "https://kismetodds.com/m/<b>", "javascript://kismetodds.com/m/1", "https://polymarket.com/event/x"])("%s is not one", (x) => expect(kismetBet(x)).toBeNull());
  it("a page of ours that is not a bet says so", () => expect(unreadLinkText("https://kismetodds.com/results")).toBe("That Kismet link doesn't go to a bet. Open the bet and copy its link."));
  it("two links in one text stay words; the exchanges' links are read as before", () => {
    expect(kismetBet("https://kismetodds.com/m/1 https://kalshi.com/markets/x")).toBeNull();
    expect(parseLink("https://kalshi.com/markets/kxfixture")).toEqual({ venue: "kalshi", parts: ["kxfixture"] });
  });
});

describe("kismetParlay", () => {
  const refs = [{ m: "6654461", side: 1 as const }, { m: "kalshi:KXNBAGAME-26DEC25LALDEN-LAL", side: 0 as const }];
  it("the link our Share button copies gives the same bets back", () => {
    const link = `https://kismetodds.com${comboUrl(refs, true)}`;
    expect(parseLegsParam(kismetParlay(link))).toEqual(refs);
    expect(parseLegsParam(kismetParlay(`A parlay on Kismet ${link}`))).toEqual(refs);   // a phone's share sheet adds the title
    expect(unreadLinkText(link)).toBeNull();
    expect(kismetBet(link)).toBeNull();
  });
  it("from the Parlay tab too", () => expect(parseLegsParam(kismetParlay(`https://kismetodds.com${comboUrl(refs, false, "/combos")}`))).toEqual(refs));
  it.each(["lakers", "", "https://kismetodds.com/check/combo", "https://evil.com/check/combo?legs=1:0", "https://kismetodds.com/results?legs=1:0", "https://kismetodds.com/combos?legs=<b>"])("not a parlay: %s", (x) => expect(kismetParlay(x)).toBeNull());
});
