// Dec 28: with six 80% bets the calculator said "Chance at least one hits: 100%" and "Chance all of them lose: 0%". The cards were guarded, the general
// percentage was not: a price of 99.7% on a shared bet's page and in a big-trade alert also read "100%".
import { expect, it } from "vitest";
import { chancePct } from "@/lib/chance";
import { pct } from "@/lib/format";
import { multiBet } from "@/lib/calc";

it("a chance short of certain never reads 100% or 0%", () => {
  expect([0.995, 0.9999].map(pct)).toEqual([">99%", ">99%"]);
  expect([0.0001, 0.0049].map(pct)).toEqual(["<1%", "<1%"]);
  expect([0, 0.005, 0.01, 0.5, 0.994, 1].map(pct)).toEqual(["0%", "1%", "1%", "50%", "99%", "100%"]);
  for (let i = 0; i <= 2000; i++) expect(pct(i / 2000)).toBe(chancePct(i / 2000));
});

it("the calculator's own lines", () => {
  const m = multiBet(Array.from({ length: 6 }, () => ({ stake: 100, price: 0.7, winProb: 0.8, rate: 0 })))!;
  expect([pct(m.any_win), pct(m.all_lose)]).toEqual([">99%", "<1%"]);
});
