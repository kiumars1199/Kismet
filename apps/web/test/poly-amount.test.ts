// Jan 1, Polymarket's bets: "btc 60k" found nothing with "Will Bitcoin reach $60,000" open: its No pays too little to list, its Yes was under the usual 40%.
import { expect, it } from "vitest";
import { sideTyped } from "@/lib/filters/sideTyped";
import { parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import type { StoreMarket } from "@/lib/types";

const bet = (question: string) => ({ id: question, question, event: question, niche: "bitcoin", category: "crypto", market_type: "other", sides: ["Yes", "No"].map((outcome, side_index) => ({ outcome, side_index })) }) as unknown as StoreMarket;
const side = (typed: string, question: string) => {
  const m = bet(question), read = (s: string) => parse(s);
  return sideTyped(typed, read(typed).text.join(" "), [m], read, () => true)?.(m)?.outcome;
};
const REACH = "Will Bitcoin reach $60,000 in December?";

it.each(["btc 60k", "bitcoin $60k", "bitcoin 60000", "bitcoin 60,000", "btc above 60k"])("%s: reaching it", (q) => expect(side(q, REACH)).toBe("Yes"));
it("under it is still the No", () => expect(side("btc under 60k", REACH)).toBe("No"));
it("another amount, a range, or a year: the list's own side", () => {
  expect(side("btc 62.5k", REACH)).toBeUndefined();
  expect(side("btc 50k", "Will the price of Bitcoin be between $48,000 and $50,000 on January 2?")).toBeUndefined();
  expect(side("bitcoin 2027", "Will Bitcoin reach $60,000 in 2027?")).toBeUndefined();
});
it("62.5k is written as the title has it", () => {
  expect(plainLines("btc $62.5k")).toBe("btc $62500");
  expect(plainLines("btc 60k")).toBe("btc 60k");
  expect(side("btc 62.5k", "Will Bitcoin reach $62,500 in December?")).toBe("Yes");
});
