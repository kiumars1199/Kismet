import { describe, expect, it } from "vitest";
import { KALSHI_URL_RE } from "@/lib/betFigures";
import { parseLink } from "@/lib/check/parse-link";
import { kalshiMarketUrl, kalshiPageUrl } from "./urls";

describe("kalshiPageUrl: one tap opens the game, not the whole league", () => {
  it("a dated game opens its own page", () => {
    const url = kalshiPageUrl("KXEPLTOTAL", "KXEPLTOTAL-26DEC26FULBRI-4");
    expect(url).toBe("https://kalshi.com/markets/kxepltotal/x/kxepltotal-26dec26fulbri");
    expect(url).toMatch(KALSHI_URL_RE);
    expect(parseLink(url)?.parts).toEqual(["kxepltotal", "x", "kxepltotal-26dec26fulbri"]);   // the bet checker reads our own links
    expect(kalshiPageUrl("KXBTCD", "KXBTCD-26DEC2217-T95000.99")).toBe("https://kalshi.com/markets/kxbtcd/x/kxbtcd-26dec2217");
    expect(kalshiMarketUrl("KXNBAGAME-26DEC22LALBOS-LAL")).toBe("https://kalshi.com/markets/kxnbagame/x/kxnbagame-26dec22lalbos");
  });
  it("anything else keeps the series page: its event can't be read off the ticker (real Kalshi exceptions, Dec 22)", () => {
    for (const [series, ticker] of [["KXELONMARS", "KXELONMARS-99"], ["KXFUSION", "KXFUSION-30-JAN01"], ["KXPERSONPRESMAM", "KXPERSONPRESMAM-45"], ["KXEUCLIMATE", "EUCLIMATE-26DEC22-A"]] as const)
      expect(kalshiPageUrl(series, ticker), ticker).toBe(`https://kalshi.com/markets/${series.toLowerCase()}`);
  });
});
