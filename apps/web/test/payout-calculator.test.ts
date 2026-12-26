// The payout calculator shows the very figure a Kalshi card shows for the same price and stake (Dec 24).
import { expect, it } from "vitest";
import { payout } from "@/components/tools/Payout";
import { kalshiStakePays } from "@/lib/kalshiHome";

it("Kalshi: equal to the card, at every whole percent", () => {
  for (let c = 1; c < 100; c++) {
    const back = payout(c / 100, 10, "0.07:kalshi")!.back;
    expect("$" + (Math.round(back * 100) / 100).toFixed(2)).toBe(kalshiStakePays(c / 100, 10).replace(",", ""));
  }
});

it("no fee: stake over price; nothing for a missing or impossible input", () => {
  expect(payout(0.4, 100, "0:none")!.back).toBeCloseTo(250);
  for (const [p, s] of [[null, 10], [0, 10], [1, 10], [0.5, null], [0.5, 0]] as const) expect(payout(p, s, "0:none")).toBeNull();
});
