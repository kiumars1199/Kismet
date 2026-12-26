// A pasted link over 500 characters was refused by the check route, and the page said "Something went wrong. Try again in a moment.":
// trying again never fixed it (Dec 25). Only the address names the bet, so the tracking after "?" or "#" is left off.
import { describe, expect, it } from "vitest";
import { linkToSend, LONG_LINK, MAX_LINK, parseLink } from "@/lib/check/parse-link";

const KALSHI = "https://kalshi.com/markets/kxnbagame/pro-basketball/kxnbagame-26nov19lacsas";
const tail = (n: number) => "utm_source=share&fbclid=" + "x".repeat(n);

describe("a pasted link with a long tail of tracking", () => {
  it("a link within the limit is sent as it was pasted", () => {
    expect(linkToSend(`  ${KALSHI}?utm_source=share  `)).toBe(`${KALSHI}?utm_source=share`);
    expect(linkToSend("Lakers vs Spurs " + KALSHI)).toBe("Lakers vs Spurs " + KALSHI);
  });
  it("over the limit, the tracking is left off and the same bet is named", () => {
    const long = `${KALSHI}?${tail(600)}`;
    expect(long.length).toBeGreaterThan(MAX_LINK);
    expect(linkToSend(long)).toBe(KALSHI);
    expect(parseLink(linkToSend(long)!)).toEqual(parseLink(KALSHI));
    expect(linkToSend(`${KALSHI}#${"y".repeat(600)}`)).toBe(KALSHI);
    expect(linkToSend(`https://polymarket.com/event/nba-hou-mem-2026-12-18?tid=${"9".repeat(600)}`)).toBe("https://polymarket.com/event/nba-hou-mem-2026-12-18");
  });
  it("the title a share sheet pastes before the link is left off with it", () => {
    expect(linkToSend(`Lakers vs Spurs ${KALSHI}?${tail(600)}`)).toBe(KALSHI);
  });
  it("an address that is itself too long cannot be sent: the page says so", () => {
    expect(linkToSend("https://kalshi.com/markets/" + "x".repeat(3000))).toBeNull();
    expect(linkToSend(`https://kalshi.com/markets/${"x".repeat(3000)}?a=1`)).toBeNull();
    expect(LONG_LINK).toMatch(/too long/);
    expect(LONG_LINK).not.toMatch(/try again/i);
  });
  it("whatever is sent fits the route", () => {
    for (const n of [0, 100, 420, 430, 600, 5000]) {
      const sent = linkToSend(`${KALSHI}?${tail(n)}`);
      expect(sent).not.toBeNull();
      expect(sent!.length).toBeLessThanOrEqual(MAX_LINK);
    }
  });
});
