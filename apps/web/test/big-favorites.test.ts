// Jan 2: "big favorites" began with Sao Paulo's weather at 99%, "huge underdogs" found nothing, and "europa league" found Counter-Strike's "Europa".
import { expect, it } from "vitest";
import { polyTeamRows } from "@/lib/check/odds";
import { parse } from "@/lib/search/parse";
import type { Side, StoreMarket } from "@/lib/types";

const game = (id: string, a: number, b: number) => {
  const sides = [a, b].map((ask, i) => ({ side_index: i, outcome: `${id}${i}`, ask })) as Side[];
  return { market: { id, event_id: id, event: `${id}0 vs. ${id}1`, question: `${id}0 vs. ${id}1`, market_type: "moneyline", sides } as unknown as StoreMarket, side: sides[0]! };
};
const rows = [game("close", 0.55, 0.47), game("far", 0.12, 0.9)];
const teams = (q: string) => polyTeamRows(parse(q), () => rows)?.map((r) => r.side.outcome);

it("a big favorite is a team at 80% or more, a big underdog one under 25%", () => {
  for (const q of ["big favorites", "heavy favorites", "biggest favourites"]) {
    expect(parse(q), q).toMatchObject({ side: "favorite", chance: [0.8, 1], text: [] });
    expect(teams(q), q).toEqual(["far1"]);
  }
  for (const q of ["big underdogs", "huge underdogs", "nba big dogs"]) expect(teams(q), q).toEqual(["far0"]);
  expect(teams("favorites")).toEqual(["close0", "far1"]);
});
it("the europa and conference leagues are not League of Legends", () => {
  expect(parse("europa league").topics).toBeUndefined();
  expect(parse("europa league").text.join(" ")).toBe("europa league");
  expect(parse("uefa conference league").text.join(" ")).toContain("conference league");
  expect(parse("league of legends").topics?.[0]).toMatch(/league/);
});
