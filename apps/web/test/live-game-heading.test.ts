// Dec 30: late in a game Kalshi has no price left for the winner, and Live's heading became the next bet's: "Chicago vs Atlanta: Spread", over the totals too.
import { expect, it } from "vitest";
import { groupLive, type LiveCandidate } from "@/lib/live";

const bet = (kind: string, end: string, question: string, label: string): LiveCandidate =>
  ({ ticker: `KXNBA${kind}-26DEC29CHIATL-${end}`, question, label, url: "", key: "26DEC29CHIATL", startedAt: 1000, volume: 1 });
const bets = [
  bet("GAME", "ATL", "Chicago vs Atlanta", "Atlanta"),
  bet("SPREAD", "ATL7", "Chicago vs Atlanta: Spread", "Atlanta wins by over 6.5 Points"),
  bet("TOTAL", "232", "Chicago vs Atlanta: Total Points", "Over 231.5 points scored"),
];
const heading = (open: LiveCandidate[]) => groupLive(bets, new Map(open.map((b) => [b.ticker, 0.6])), 2000).games.map((g) => g.title);

it("a live game is named by its teams, whichever of its bets still have a price", () => {
  expect(heading(bets)).toEqual(["Chicago vs Atlanta"]);
  expect(heading(bets.slice(1))).toEqual(["Chicago vs Atlanta"]);
  expect(heading(bets.slice(2))).toEqual(["Chicago vs Atlanta"]);
});
