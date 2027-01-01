// Two shapes of link that were refused as "doesn't go to a bet" (Jan 1).
import { describe, expect, it } from "vitest";
import { parseLink } from "@/lib/check/parse-link";

describe("parseLink", () => {
  it("reads Kalshi's older /events/ address like /markets/", () => {
    expect(parseLink("https://kalshi.com/events/KXNBAGAME-26NOV19LACSAS")).toEqual({ venue: "kalshi", parts: ["KXNBAGAME-26NOV19LACSAS"] });
    expect(parseLink("kalshi.com/events/kxnbagame/kxnbagame-26nov19lacsas")).toEqual({ venue: "kalshi", parts: ["kxnbagame", "kxnbagame-26nov19lacsas"] });
    expect(parseLink("https://kalshi.com/markets/kxnbagame")).toEqual({ venue: "kalshi", parts: ["kxnbagame"] });
  });
  it("reads the kind of page whatever its capitals, and leaves the bet's name as written", () => {
    expect(parseLink("HTTPS://POLYMARKET.COM/EVENT/NBA-HOU-MEM")).toEqual({ venue: "polymarket", parts: ["NBA-HOU-MEM"] });
    expect(parseLink("https://kalshi.com/Markets/KXNBAGAME")).toEqual({ venue: "kalshi", parts: ["KXNBAGAME"] });
    expect(parseLink("https://polymarket.com/es/Event/some-bet")).toEqual({ venue: "polymarket", parts: ["some-bet"] });
  });
  it("still refuses pages that name no bet", () => {
    expect(parseLink("https://kalshi.com/events")).toBeNull();
    expect(parseLink("https://kalshi.com/portfolio/x")).toBeNull();
    expect(parseLink("https://polymarket.com/sports/nba/games")).toBeNull();
  });
});
