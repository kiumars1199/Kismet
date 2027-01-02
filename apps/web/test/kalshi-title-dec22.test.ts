// Real Kalshi bets open on Dec 22, 2026 whose titles read badly: "Spread: Not Wyoming wins by over 7.5 points", "PAOK advances not to win".
import { expect, it } from "vitest";
import { kalshiAbout, kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";

it.each([
  ["Wyoming vs Denver: Spread", "Wyoming wins by over 7.5 points", "Wyoming vs Denver: Wyoming to win by 8 or more points", "Wyoming vs Denver: Wyoming not to win by 8 or more points"],
  ["Mansfield vs Leyton Orient: Spread", "Mansfield wins by more than 2.5 goals", "Mansfield vs Leyton Orient: Mansfield to win by 3 or more goals", "Mansfield vs Leyton Orient: Mansfield not to win by 3 or more goals"],
  ["Louisiana vs Jacksonville St.: Winning Margin", "Louisiana wins by 7-14 points", "Louisiana vs Jacksonville St.: Louisiana to win by 7 to 14 points", "Louisiana vs Jacksonville St.: Louisiana not to win by 7 to 14 points"],
  ["Inter vs Lazio: First Half Spread", "Lazio wins the 1H by more than 1.5 goals", "Inter vs Lazio: Lazio to win by 2 or more goals in the 1st half", "Inter vs Lazio: Lazio not to win by 2 or more goals in the 1st half"],
  ["Inter vs Lazio: First Half Total", "Over 3.5 1H goals scored", "Inter vs Lazio: 4 or more goals in the 1st half", "Inter vs Lazio: 3 or fewer goals in the 1st half"],
  ["Inter vs Lazio: First Half BTTS", "1st Half: Both Teams To Score", "Inter vs Lazio: both teams to score in the 1st half", "Inter vs Lazio: at least one team not to score in the 1st half"],
  ["Inter vs Lazio: First Half Winner", "Tie 1st Half", "Inter vs Lazio: a draw in the 1st half", "Inter vs Lazio: not a draw in the 1st half"],
  ["Louisiana vs Jacksonville St.: 4th Quarter Total", "Over 7.5 points", "Louisiana vs Jacksonville St.: 8 or more points in the 4th quarter", "Louisiana vs Jacksonville St.: 7 or fewer points in the 4th quarter"],
  ["Louisiana vs Jacksonville St.: 1st Quarter Winner", "Louisiana", "Louisiana vs Jacksonville St.: Louisiana to win the 1st quarter", "Louisiana vs Jacksonville St.: Louisiana not to win the 1st quarter"],
  ["Inter vs Lazio: Regulation Time Moneyline", "Reg Time: Tie", "Inter vs Lazio: a draw in regulation time", "Inter vs Lazio: not a draw in regulation time"],
  ["Inter vs Lazio: Regulation Time Moneyline", "Reg Time: Inter", "Inter to beat Lazio in regulation time", "Inter vs Lazio: Inter not to win in regulation time"],
  ["Inter vs Lazio: Regulation Time Total Goals", "Reg Time: Over 6.5 goals scored", "Inter vs Lazio: 7 or more goals in regulation time", "Inter vs Lazio: 6 or fewer goals in regulation time"],
  ["PAOK vs Larissa", "PAOK advances", "PAOK vs Larissa: PAOK to advance", "PAOK vs Larissa: PAOK not to advance"],
  ["North Dakota vs Colorado: Overtime", "Game goes to overtime", "North Dakota vs Colorado: goes to overtime", "North Dakota vs Colorado: no overtime"],
  ["Louisiana vs Jacksonville St.: First Team to Score a TD", "Louisiana", "Louisiana vs Jacksonville St.: Louisiana to score the first touchdown", "Louisiana vs Jacksonville St.: Louisiana not to score the first touchdown"],
  ["Zero Tenacity vs. V: Map 2 Winner", "Zero Tenacity", "Zero Tenacity vs. V: Zero Tenacity to win map 2", "Zero Tenacity vs. V: Zero Tenacity not to win map 2"],
  ["Basket Mestre 1958 vs Elachem Vigevano 1955", "Elachem Vigevano 1955", "Elachem Vigevano 1955 to beat Basket Mestre 1958", "Basket Mestre 1958 vs Elachem Vigevano 1955: Elachem Vigevano 1955 not to win"],
  ["Green Bay vs Chicago: Passing Yards", "Jordan Love: 375+", "Green Bay vs Chicago: Jordan Love, 375 or more passing yards", "Green Bay vs Chicago: Jordan Love, 374 or fewer passing yards"],
  ["Green Bay vs Chicago: 1st Half Touchdowns", "Savion Williams: 1+", "Green Bay vs Chicago: Savion Williams, 1 or more touchdowns in the 1st half", "Green Bay vs Chicago: Savion Williams, no touchdowns in the 1st half"],
  ["Green Bay vs Chicago: Team Sacks", "Green Bay: 6+", "Green Bay vs Chicago: Green Bay, 6 or more sacks", "Green Bay vs Chicago: Green Bay, 5 or fewer sacks"],
  ["Green Bay vs Chicago: Fantasy Points", "Trey Smack: Over 7.2", "Green Bay vs Chicago: Trey Smack, over 7.2 fantasy points", "Green Bay vs Chicago: Trey Smack, 7.2 or fewer fantasy points"],
  ["Green Bay vs Chicago: First Team to Score a TD", "No team", "Green Bay vs Chicago: no team to score a touchdown", "Green Bay vs Chicago: at least one team to score a touchdown"],
  ["Jake Paul vs Cedric Doumbe: Round of Finish", "Fight ends before round 8", "Jake Paul vs Cedric Doumbe: Round of Finish: Fight ends before round 8", "Jake Paul vs Cedric Doumbe: Round of Finish: fight doesn't end before round 8"],
  ["Green Bay vs Chicago: Winning Margin", "Green Bay by 7 to 14", "Green Bay vs Chicago: Green Bay to win by 7 to 14", "Green Bay vs Chicago: Green Bay not to win by 7 to 14"],
  ["Size of Fed balance sheet at end of 2026", "Above $7.3 trillion", "Size of Fed balance sheet at end of 2026: Above $7.3 trillion", "Size of Fed balance sheet at end of 2026: $7.3 trillion or below"],
  ["Which song will chart?", "Road to Nowhere", "Which song will chart? Road to Nowhere", "Which song will chart? Not Road to Nowhere"],
  ["Green Bay vs Chicago: Player Longest Reception", "Savion Williams: over 14.5 yards", "Green Bay vs Chicago: Savion Williams, longest reception of 15 or more yards", "Green Bay vs Chicago: Savion Williams, longest reception of 14 or fewer yards"],
  ["Crystal Palace vs Arsenal: Total Corners", "9+ corners", "Crystal Palace vs Arsenal: 9 or more corners", "Crystal Palace vs Arsenal: 8 or fewer corners"],
  ["Green Bay vs Chicago: 1st Touchdown", "Savion Williams", "Green Bay vs Chicago: Savion Williams to score the first touchdown", "Green Bay vs Chicago: Savion Williams not to score the first touchdown"],
  ["Green Bay vs Chicago: 1st Green Bay Touchdown", "Savion Williams", "Green Bay vs Chicago: Savion Williams to score Green Bay's first touchdown", "Green Bay vs Chicago: Savion Williams not to score Green Bay's first touchdown"],
  ["Green Bay vs Chicago: 1st Quarter Both Teams to Score", "Both teams score", "Green Bay vs Chicago: both teams to score in the 1st quarter", "Green Bay vs Chicago: at least one team not to score in the 1st quarter"],
  ["Tammara Thibeault vs Melinda Watpool: Go the Distance", "Fight goes the distance", "Tammara Thibeault vs Melinda Watpool: goes the distance", "Tammara Thibeault vs Melinda Watpool: not to go the distance"],
  ["Green Bay vs Chicago: Tie", "Game to end in a tie", "Green Bay vs Chicago: a tie", "Green Bay vs Chicago: not a tie"],
  ["Green Bay vs Chicago: Safety", "Safety", "Green Bay vs Chicago: Safety", "Green Bay vs Chicago: no Safety"],
  ["Silver price on Dec 24, 2026 at 1:45 PM EST?", "Above $61.99", "Silver price on Dec 24, 2026 at 1:45 PM EST: Above $61.99", "Silver price on Dec 24, 2026 at 1:45 PM EST: $61.99 or below"],
  ["7Y US Treasury yield on Dec 23, 2026?", "5.09% or above", "7Y US Treasury yield on Dec 23, 2026: 5.09% or above", "7Y US Treasury yield on Dec 23, 2026: Below 5.09%"],
  ["When will the FY2027 NDAA become law?", "Before Dec 25, 2026", "When will the FY2027 NDAA become law? Before Dec 25, 2026", "When will the FY2027 NDAA become law? Not before Dec 25, 2026"],
])("%s + %s", (q, o, yes, no) => {
  expect(kalshiTitle(q, o)).toBe(yes);
  expect(kalshiTitle(q, `Not ${o}`)).toBe(no);
});

it.each([
  ["Colts at Texans", "Houston", "Houston"], ["Colts at Texans", "Not Houston", "Not Houston"],
  ["Wyoming vs Denver: Spread", "Not Wyoming wins by over 7.5 points", "Wyoming not to win by 8 or more points"],
  ["Wyoming vs Denver: Point Total", "Over 154.5 points", "155 or more points"],
  ["Inter vs Lazio: Regulation Time Moneyline", "Reg Time: Inter", "Inter to beat Lazio in regulation time"],
  ["PAOK vs Larissa", "Not PAOK advances", "PAOK not to advance"],
  ["Silver price on Dec 24?", "Not Above $61.99", "$61.99 or below"], ["Oil price on Dec 24", "Not Above $93.99", "$93.99 or below"], ["Oil price on Dec 24", "Not 5 or above", "Below 5"], ["Will it rain in NYC?", "No", "No"],
])("side words: %s + %s", (q, o, want) => expect(kalshiSideText(q, o)).toBe(want));

it("the other side of a yes/no bet is No, never \"not Yes\" (Dec 24)", () => {
  expect(kalshiTitle("Government shutdown", "Not Yes")).toBe("Government shutdown: No");
  expect(kalshiTitle("Government shutdown", "Yes")).toBe("Government shutdown: Yes");
});

it("a yearly inflation bet says so, not 'CPI YoY' (Dec 30)", () => {
  const q = "CPI YoY in December";
  expect(kalshiTitle(q, "Above 3.0%")).toBe("Yearly inflation (CPI) in December: Above 3.0%");
  expect(kalshiTitle(q, "Not Above 3.0%")).toBe("Yearly inflation (CPI) in December: 3.0% or below");
  expect(kalshiSideText(q, "Above 3.0%")).toBe("Above 3.0%");
  expect(kalshiSideText(q, "Not Above 3.0%")).toBe("3.0% or below");
  expect(kalshiAbout(q, "Above 3.0%")).toBe("Yearly inflation (CPI) in December");
});
