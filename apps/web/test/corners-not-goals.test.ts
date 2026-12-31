// Dec 31, on the real published list: 54 bets on corners were named as bets on goals, so someone could buy a different bet than the one they read.
import { expect, it } from "vitest";
import { plainTitle } from "@/lib/card";

const names = (question: string) => (["Over", "Under"] as const).map((outcome, side_index) =>
  plainTitle({ question, event: "Real Madrid CF vs. Getafe CF - Total Corners", category: "sports", niche: "soccer", market_type: "totals" } as never, { outcome, side_index } as never));

it.each([
  ["Real Madrid CF vs. Getafe CF: O/U 7.5 Total Corners", "Real Madrid vs Getafe: 8 or more corners", "Real Madrid vs Getafe: 7 or fewer corners"],
  ["Real Madrid CF vs. Getafe CF: 1st Half O/U 3.5 Total Corners", "Real Madrid vs Getafe: 4 or more corners in the 1st half", "Real Madrid vs Getafe: 3 or fewer corners in the 1st half"],
  ["Real Madrid CF vs. Getafe CF: Real Madrid CF O/U 2.5 Corners", "Real Madrid: 3 or more corners", "Real Madrid: 2 or fewer corners"],
  ["Real Madrid CF vs. Getafe CF: Getafe CF O/U 0.5", "Getafe to score 1 or more goals", "Getafe to score no goals"],
])("%s", (q, over, under) => expect(names(q)).toEqual([over, under]));
