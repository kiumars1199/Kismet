// Kalshi's question-shaped bets, read off 316 live series (Dec 24): the names say the bet instead of a question with a word after it.
import { describe, expect, it } from "vitest";
import { kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";

describe("question-shaped Kalshi bets", () => {
  it.each([
    ["Who will be the next DNC Chair?", "Ben Wikler", "Ben Wikler to be the next DNC Chair", "Ben Wikler not to be the next DNC Chair"],
    ["Who will the next Pope be?", "Pierbattista Pizzaballa", "Pierbattista Pizzaballa to be the next Pope", "Pierbattista Pizzaballa not to be the next Pope"],
    ["Who will leave office first: Carney or Burnham?", "Mark Carney", "Mark Carney to leave office first (Carney or Burnham)", "Mark Carney not to leave office first (Carney or Burnham)"],
    ["Which party will win the 2032 Presidential Election?", "Democratic party", "Democratic party to win the 2032 Presidential Election", "Democratic party not to win the 2032 Presidential Election"],
    ["Los Angeles Mayor winner?", "Nithya Raman", "Los Angeles Mayor: Nithya Raman to win", "Los Angeles Mayor: Nithya Raman not to win"],
    ["Pro Basketball MVP Winner", "Luka Doncic", "Pro Basketball MVP: Luka Doncic to win", "Pro Basketball MVP: Luka Doncic not to win"],   // no question mark (Dec 30)
    ["College Football National Championship Winner", "Notre Dame", "College Football National Championship: Notre Dame to win", "College Football National Championship: Notre Dame not to win"],
    ["Texas Senate winner? (2032)", "Democratic party", "Texas Senate (2032): Democratic party to win", "Texas Senate (2032): Democratic party not to win"],
    ["2030 Mexico Presidential election winner? (Party)", "Morena", "2030 Mexico Presidential election: Morena to win", "2030 Mexico Presidential election: Morena not to win"],
    ["Will Elon Musk visit Mars in his lifetime?", "Mars", "Will Elon Musk visit Mars in his lifetime? Yes", "Will Elon Musk visit Mars in his lifetime? No"],
    ["Next Pirates of the Caribbean film: Will Johnny Depp be cast?", "Johnny Depp", "Next Pirates of the Caribbean film: Will Johnny Depp be cast? Yes", "Next Pirates of the Caribbean film: Will Johnny Depp be cast? No"],
    ["How much will a ticket cost?", "At least $100", "How much will a ticket cost? At least $100", "How much will a ticket cost? Less than $100"],
    ["2029 inflation × 2028 winner", "Democrat, 1.9% or below", "2029 inflation × 2028 winner: Democrat, 1.9% or below", "2029 inflation × 2028 winner: not both Democrat and 1.9% or below"],
  ])("%s + %s", (q, o, yes, no) => {
    expect(kalshiTitle(q, o)).toBe(yes);
    expect(kalshiTitle(q, `Not ${o}`)).toBe(no);
  });
  it("leaves alone what a rewrite would get wrong", () => {
    expect(kalshiTitle("Will Ramp or Brex IPO first?", "Ramp")).toBe("Will Ramp or Brex IPO first? Ramp");   // a choice, not yes or no
    expect(kalshiTitle("Who will Trump nominate as Fed Chair?", "Kevin Warsh")).toBe("Who will Trump nominate as Fed Chair? Kevin Warsh");   // the answer is not who acts
    expect(kalshiTitle("Which G7 leader will leave office next?", "Mark Carney")).toBe("Which G7 leader will leave office next? Mark Carney");   // "next" among the G7 only
    expect(kalshiTitle("Who will win the title?", "No one")).toBe("Who will win the title? No one");
    expect(kalshiTitle("How high will unemployment get before 2030?", "Above 5%")).toBe("How high will unemployment get before 2030? Above 5%");
  });
  it("a side's own button stays short", () => {
    expect(kalshiSideText("Who will be the next DNC Chair?", "Not Ben Wikler")).toBe("Not Ben Wikler");
    expect(kalshiSideText("Will Elon Musk visit Mars in his lifetime?", "Not Mars")).toBe("No");
    expect(kalshiSideText("How much will a ticket cost?", "Not at least $100")).toBe("Less than $100");
  });
});
