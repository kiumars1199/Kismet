// Dec 31: "ravens" in Add a bet listed "Bengals to beat Ravens" and never the Ravens' own bet: on Polymarket one bet holds both teams.
import { expect, it } from "vitest";
import { namedSides, typedSides, winnersFirst } from "@/lib/check/named-side";
import { parse } from "@/lib/search/parse";
import type { StoreMarket } from "@/lib/types";

const bet = (id: string, names: [string, string], market_type = "moneyline", niche = "nfl") => {
  const market = { id, question: id, niche, market_type, sides: names.map((outcome, side_index) => ({ outcome, side_index, ask: side_index ? 0.84 : 0.17 })) } as unknown as StoreMarket;
  return { market, side: market.sides[1]! };   // the likelier side, as the list gives it
};
const game = bet("game", ["Ravens", "Bengals"]), spread = bet("spread", ["Ravens", "Bengals"], "spreads"), total = bet("total", ["Over", "Under"], "totals");
const sides = (q: string, ...rows: ReturnType<typeof bet>[]) => namedSides(rows, q).map((r) => `${r.market.id} ${r.side.outcome}`);

it("the team typed comes first, and the one game keeps its other side", () => {
  for (const q of ["ravens", "ravens to win", "ravens to beat bengals", "ravens vs bengals", "baltimore", "raven"]) expect(sides(q, game), q).toEqual(["game Ravens", "game Bengals"]);
  for (const q of ["bengals", "cincinnati", "bengals over"]) expect(sides(q, game)[0], q).toBe("game Bengals");
});
it("its spread is the typed team's too; a total has no team", () => {
  expect(sides("ravens", game, spread, total)).toEqual(["game Ravens", "game Bengals", "spread Ravens", "total Under"]);
  expect(sides("ravens bengals", spread)).toEqual(["spread Bengals"]);
});
it("several games: the typed team in each, no room spent on the others", () => {
  expect(sides("ravens", game, bet("next", ["Ravens", "Steelers"]))).toEqual(["game Ravens", "next Ravens"]);
});
it("a search that asks for a side another way keeps it", () => {
  for (const q of ["ravens to lose", "ravens not to win", "ravens underdogs", "ravens 1.2x", "nfl today", "the game"]) expect(sides(q, game), q).toEqual(["game Bengals"]);
});
it("a word both teams share names neither", () => {
  expect(sides("new york", bet("ny", ["New York Rangers", "New York Islanders"], "moneyline", "nhl"))).toEqual(["ny New York Islanders"]);
});

const yesNo = (id: string, question: string, niche = "soccer") => { const r = bet(id, ["Yes", "No"], "other", niche); r.market.question = question; return r; };
const picked = (q: string, ...rows: ReturnType<typeof bet>[]) => typedSides(rows, q, (s) => parse(s)).map((r) => r.side.outcome);
it("a Yes or No bet is the thing typed happening, unless a not was typed", () => {
  const draw = yesNo("d", "Will Arsenal vs. Brentford end in a draw?"), rain = yesNo("r", "Will it rain in Miami on December 31?", "weather");
  expect(picked("arsenal draw", draw)).toEqual(["Yes"]);
  expect(picked("rain in miami", rain)).toEqual(["Yes"]);
  expect(picked("no rain in miami", rain)).toEqual(["No"]);
  expect(picked("arsenal win or draw", draw)).toEqual(["No"]);   // left as it was
});
it("over and under are the side typed; neither keeps the likelier one", () => {
  const over = bet("t", ["Over", "Under"], "totals", "nba"), low = { ...over, side: over.market.sides[0]! };
  expect(picked("clippers cavs under", low)).toEqual(["Under"]);
  expect(picked("clippers cavs over", over)).toEqual(["Over"]);
  expect(picked("clippers cavs", over)).toEqual(["Under"]);
});
it("a search for a topic or a payout alone keeps the side it found", () => {
  const draw = yesNo("d", "Will Arsenal vs. Brentford end in a draw?");
  for (const q of ["soccer", "soccer today", "arsenal 1.2x", "arsenal favorites"]) expect(picked(q, draw), q).toEqual(["No"]);
});
it("who wins the game leads, unless the words ask for another bet", () => {
  const goals = yesNo("g", "Will Manchester United win by 2 or more?"), win = bet("w", ["Yes", "No"]), order = (q: string) => winnersFirst([goals, win], q, (s) => parse(s)).map((r) => r.market.id);
  win.market.event = "Manchester United FC vs. Brighton & Hove Albion FC";
  expect(order("man u")).toEqual(["w", "g"]);
  expect(order("soccer")).toEqual(["w", "g"]);   // Jan 1: a sport alone leads with who wins too
  for (const q of ["man u spread", "man u 1.5x"]) expect(order(q), q).toEqual(["g", "w"]);
});
