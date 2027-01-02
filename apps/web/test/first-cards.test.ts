// After a tab tap Today draws its first cards, then the rest. The first ones must be the top of the final page, sport by sport: taken from the
// list before it was grouped, they were spread over later sports and jumped when the rest arrived (Dec 23).
import { expect, it } from "vitest";
import { firstCards } from "@/components/screener/BestBets";

it("the first cards are the top of the grouped page", () => {
  const groups = [{ sport: "NFL", slots: [1, 2, 3, 4] }, { sport: "NBA", slots: [5, 6, 7] }, { sport: "NHL", slots: [8] }];
  expect(firstCards(groups, 6)).toEqual([{ sport: "NFL", slots: [1, 2, 3, 4] }, { sport: "NBA", slots: [5, 6] }]);
  expect(firstCards(groups, 4)).toEqual([{ sport: "NFL", slots: [1, 2, 3, 4] }]);
  expect(firstCards(groups, 50)).toEqual(groups);
});
