// Dec 31: "ravens" in Add a bet listed "Bengals to beat Ravens" and never the Ravens' own bet: on Polymarket one bet holds both teams.
import { expect, it } from "vitest";
import { namedSides } from "@/lib/check/named-side";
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
