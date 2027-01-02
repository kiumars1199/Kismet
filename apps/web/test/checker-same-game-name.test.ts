// Jan 2: a player's points, a spread and a total of one game read "Keep one of the 3 Boston vs Utah: Points bets", though two of them are not about points.
import { expect, it } from "vitest";
import { sameEventAdvice, sameEvents } from "@/lib/check/combo";

const leg = (event: string, eventId = event, game = "g") => ({ key: event, eventId, game, event });
it.each([
  [["Boston vs Utah: Points", "Boston vs Utah: Spread", "Boston vs Utah: Total Points"], "Boston vs Utah"],
  [["Boston vs Utah: Total Points", "Boston vs Utah"], "Boston vs Utah"],
  [["Boston vs Utah: Points", "Boston vs Utah: Points"], "Boston vs Utah: Points"],
  [["Colts vs. Texans - Player Props", "Colts vs. Texans"], "Colts vs. Texans"],
])("%j: %s", (events, name) => {
  expect(sameEvents(events.map((e) => leg(e)))).toEqual([name]);
  expect(sameEvents([...events].reverse().map((e) => leg(e)))).toEqual([name]);
});
it("a question keeps no question mark inside the advice", () =>
  expect(sameEventAdvice([leg("Fed decision in Jan 2027?"), leg("Fed decision in Jan 2027?")])).toEqual(["Drop one of the two Fed decision in Jan 2027 bets."]));
