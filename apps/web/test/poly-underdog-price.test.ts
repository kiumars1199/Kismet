// Dec 31: "underdogs tonight" began with a tennis player paying 1.24x: hardly traded, both players cost over 75%, and the cheaper one was called the underdog.
import { expect, it } from "vitest";
import { polySidesBy } from "@/lib/check/odds";
import type { StoreMarket } from "@/lib/types";

const game = (id: string, a: number, b: number, names = ["A", "B"], event_id = id) =>
  ({ id, event_id, question: id, market_type: "moneyline", sides: [{ outcome: names[0], ask: a }, { outcome: names[1], ask: b }] }) as unknown as StoreMarket;

it("an underdog costs half or less", () => {
  const ms = [game("thin", 0.79, 0.95), game("real", 0.36, 0.65), game("level", 0.51, 0.51)];
  expect([...polySidesBy(ms, "underdog")]).toEqual([["real", 0]]);
  expect([...polySidesBy(ms, "favorite")]).toEqual([["thin", 1], ["real", 1]]);
});
it("soccer: the likelier of the two teams, and no draw", () => {
  const yes = ["Yes", "No"], win = (id: string, a: number, b: number) => ({ ...game(id, a, b, yes, "m"), question: `Will ${id} win on 2027-01-02?` });
  const ms = [win("home", 0.5, 0.52), win("away", 0.2, 0.82), game("transfer", 0.1, 0.9, yes, "t"), game("transfer2", 0.3, 0.7, yes, "t"), { ...game("draw", 0.3, 0.72, yes, "m"), question: "Will A vs. B end in a draw?" }];
  expect([...polySidesBy(ms, "favorite")]).toEqual([["home", 0]]);
  expect([...polySidesBy(ms, "underdog")]).toEqual([["away", 0]]);
});
