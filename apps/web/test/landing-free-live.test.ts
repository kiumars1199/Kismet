// The front page, with Kalshi on (Dec 24). "Is it really free?" said a free account is "at least 15 minutes behind" and that Pro adds
// "live". Free sees the same live Kalshi prices (decisions.md K2; the plan cards say "Kalshi prices live"): the delay is Polymarket's only.
// The page undersold Free and named the wrong reason to pay. With Kalshi off the old words stand, byte for byte.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { faq, proLine } = await import("@/components/landing/Landing");
const { PLANS } = await import("@/components/pricing/plan-copy");

const free = (kalshiOn: boolean) => faq("at least 15 minutes behind", kalshiOn).find((x) => x.q === "Is it really free?")!.a;

describe("front page: what Free gets and what Pro adds", () => {
  it("Kalshi on: Free has live Kalshi prices; Pro adds every bet, not 'live'", () => {
    const a = free(true);
    expect(a).toBe("Yes. A free account shows the top 3 bets in each payout range, with live Kalshi prices and no card. Pro and Premium show every bet in each range and start with 7 days free. Cancel any time.");
    expect(a).not.toMatch(/behind|, live,/);
    expect(proLine(true)).toBe("every bet, 7 days free.");
  });
  it("it agrees with the Free plan card", () => {
    expect(PLANS.find((p) => p.id === "free")!.points.some((x) => x.startsWith("Kalshi prices live"))).toBe(true);
  });
  it("Kalshi off: the Polymarket words, unchanged", () => {
    expect(free(false)).toBe("Yes. A free account shows the top 3 bets in each payout range, at least 15 minutes behind, with no card. Pro and Premium show every bet in each range, live, and start with 7 days free. Cancel any time.");
    expect(proLine(false)).toBe("every bet, live, 7 days free.");
  });
});
