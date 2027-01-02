// K1 follow-up: signed-out copy names Kalshi with the switch on; with it off every string is today's Polymarket wording.
import { describe, expect, it } from "vitest";
import { bannedHits } from "@/lib/banned";
import { venueCopy } from "@/lib/venueCopy";

const strings = (kalshiOn: boolean): string[] => {
  const c = venueCopy(kalshiOn);
  return [...c.step, c.placeAnswer, c.whoAnswer(18, "US"), c.aboutRead, c.aboutIntro, c.aboutCover, c.pricingPlace, c.ogAlt, c.tagline];
};

describe("venueCopy", () => {
  it("switch off: Polymarket wording, no Kalshi word except the old about line", () => {
    const off = strings(false);
    expect(off.every((t) => /Polymarket/.test(t))).toBe(true);
    expect(off.filter((t) => /Kalshi/.test(t))).toEqual([venueCopy(false).aboutCover]);
    expect(venueCopy(false).step[0]).toBe("Bet on Polymarket, or don't");
    expect(venueCopy(false).whoAnswer(18, "US")).toBe("Adults 18+ in the US. Polymarket US isn't open in every state, so check your local rules before you bet.");
  });
  it("switch on: Kalshi is the venue, Polymarket only as the second one", () => {
    const on = strings(true);
    expect(on.every((t) => /Kalshi/.test(t))).toBe(true);
    expect(venueCopy(true).step[0]).toBe("Bet on Kalshi, or don't");
    expect(venueCopy(true).placeAnswer).toContain("Kalshi (or Polymarket)");
    expect(venueCopy(true).aboutRead).not.toMatch(/Polymarket/);
  });
  // Dec 27: Pricing's "Do you place bets for me?" answered in a trader's words ("never places orders. Each market links to..."), where the
  // front page says "bets". The same words everywhere now.
  it.each([false, true])("Pricing's answer (Kalshi %s) says bets, never orders or markets", (kalshiOn) => {
    const a = venueCopy(kalshiOn).pricingPlace;
    expect(a).not.toMatch(/\border|\bmarket/i);
    expect(a).toMatch(/^No\. Kismet never places bets\. Each bet links to .+, where you decide and place it yourself\.$/);
  });
  it("no banned wording on the Kalshi strings", () => {
    for (const t of strings(true)) expect(bannedHits(t, { counts: true })).toEqual([]);
  });
});
