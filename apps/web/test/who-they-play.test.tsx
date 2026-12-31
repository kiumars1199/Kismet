// Dec 31: Today and Parlay said "Browns to win, or lose by 7 or less" and never against whom, on Polymarket. All bets, emails and My bets did.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PolymarketRowView } from "@/components/screener/PolymarketRow";
import { fullTitle } from "@/lib/card";

const side = (outcome: string, side_index: 0 | 1) => ({ outcome, side_index, ask: 0.5, mid: 0.5, fee: 0, win_prob: 0.5, win_prob_low: 0.4, model_neff: 10, roi_pct: 0 });
const bet = (question: string, event: string, outcomes: [string, string], market_type: string, niche = "nfl") => {
  const sides = outcomes.map((o, i) => side(o, i as 0 | 1));
  return { id: "1", question, event, sides, best: sides[0], market_type, niche, category: "sports", slug: "x", url: "https://polymarket.com/event/x", tags: [], closes_at: 1_798_800_000, us: null, derived: {} };
};
it("Today's card names the other team", () => {
  const m = bet("Spread: Browns (+7.5)", "Browns vs. Bengals", ["Browns", "Bengals"], "spreads");
  const card = renderToStaticMarkup(<PolymarketRowView r={{ market: m, side: m.sides[0] } as never} sport="NFL" day="Sun" />);
  expect(card).toContain("Browns to win, or lose by 7 or less (vs Bengals)");
});
it.each([
  ["Lakers vs. Hornets", "Lakers vs. Hornets", ["Lakers", "Hornets"], "moneyline", "Lakers to beat Hornets"],
  ["Real Madrid CF O/U 2.5 Corners", "Real Madrid CF vs. Getafe CF", ["Over", "Under"], "totals", "Real Madrid: 3 or more corners (vs Getafe)"],
  ["Will RCD Espanyol de Barcelona win on 2027-01-03?", "RCD Espanyol de Barcelona vs. FC Barcelona", ["Yes", "No"], "moneyline", "RCD Espanyol de Barcelona to beat Barcelona"],
  ["Will FC Barcelona win on 2027-01-03?", "RCD Espanyol de Barcelona vs. FC Barcelona", ["Yes", "No"], "moneyline", "Barcelona to beat RCD Espanyol de Barcelona"],
] as const)("%s", (question, event, outcomes, type, want) => {
  const m = bet(question, event, [...outcomes] as [string, string], type, "soccer"), t = fullTitle(m as never, m.sides[0] as never);
  expect(t).toBe(want);
});
