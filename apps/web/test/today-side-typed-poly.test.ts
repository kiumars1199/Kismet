// Dec 31, on Polymarket's real list: Today showed "47 or fewer points" for "over 47.5", and players not to score for "anytime touchdown" (Kalshi's too).
import { expect, it } from "vitest";
import { sideTyped } from "@/lib/filters/sideTyped";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const market = (question: string, sides: string[] = ["Yes", "No"], id = "1") => ({ id, question, event_id: "e", sides: sides.map((outcome, side_index) => ({ outcome, side_index })) }) as unknown as StoreMarket;
const side = (q: string, m: StoreMarket) => sideTyped(q, parse(q).text.join(" "), [m], (s) => parse(s), () => true)?.(m)?.outcome;

const total = market("Memphis vs. Louisiana Tech: O/U 47.5", ["Over", "Under"]), above = market("Will the price of Bitcoin be above $54,000 on December 31?"), low = market("Will South Korea ETF (EWY) hit (LOW) $118 in December?");
it.each([
  ["memphis over 47.5", total, "Over"], ["memphis under 47.5", total, "Under"], ["memphis 47.5", total, undefined],
  ["bitcoin above 54000", above, "Yes"], ["bitcoin under 54000", above, "No"], ["ewy under 118", low, "Yes"],
  ["bitcoin above 52000", market("Will the price of Bitcoin be between $52,000 and $54,000 on December 31?"), undefined],
  ["lakers", total, undefined],
])("%s", (q, m, want) => expect(side(q, m)).toBe(want));

const kelce = market("Travis Kelce: Anytime Touchdown"), kalshi = market("Denver vs Kansas City: 1st Touchdown", ["Travis Kelce", "Not Travis Kelce"], "kalshi:KXNFLFIRSTTD-26DEC27KCDEN-KCTK87"), two = market("Drew Allar: Passing Touchdowns O/U 1.5", ["Over", "Under"]);
it("a touchdown typed is the player scoring it, unless a not was typed", () => {
  expect(side("kelce touchdown", kelce)).toBe("Yes");
  expect(side("anytime td", kelce)).toBe("Yes");
  expect(side("kelce no touchdown", kelce)).toBe("No");
  expect(side("first touchdown scorer", kalshi)).toBe("Travis Kelce");
  expect(side("allar passing touchdowns", two)).toBeUndefined();
  expect(side("allar over 1.5 touchdowns", two)).toBe("Over");
});

it("a draw typed is the draw; win or draw is not", () => {
  const draw = market("Will Arsenal FC vs. Brentford FC end in a draw?");
  expect(side("arsenal draw", draw)).toBe("Yes");
  for (const q of ["arsenal", "arsenal win or draw", "arsenal draw no bet"]) expect(side(q, draw), q).toBeUndefined();
});
