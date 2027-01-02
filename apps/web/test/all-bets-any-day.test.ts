// Jan 2: "kentucky tonight" on All bets said "No Kalshi bets match. Try other words", with Kentucky's next game open three days later.
import { expect, it } from "vitest";
import { otherDays } from "@/lib/check/without-day";

it("the words typed, without their day", () => {
  for (const [q, want] of [["kentucky tonight", "kentucky"], ["lakers tomorrow", "lakers"], ["nfl tonight", "nfl"], ["tonight nba", "nba"], ["kentucky jan 9", "kentucky"]]) expect(otherDays(q), q).toBe(want);
});
it("nothing where no day was typed, or only a day", () => {
  for (const q of [undefined, "", "  ", "kentucky", "nfl", "tonight", "jan 9"]) expect(otherDays(q), String(q)).toBeUndefined();
});
