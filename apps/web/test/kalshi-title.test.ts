import { describe, expect, it } from "vitest";
import { kalshiTitle } from "@/lib/kalshiHome";

describe("kalshiTitle", () => {
  it("names the winner in plain words", () => {
    expect(kalshiTitle("Juventus vs Udinese", "Juventus")).toBe("Juventus to beat Udinese");
    expect(kalshiTitle("Sacramento at Denver", "Denver")).toBe("Denver to beat Sacramento");
  });
  it("says a total as whole numbers, never 'Over 225.5'", () => {
    expect(kalshiTitle("Sacramento at Denver: Total Points", "Over 225.5 points")).toBe("Sacramento at Denver: 226 or more points");
    expect(kalshiTitle("Sacramento at Denver: Total Points", "Under 225.5 points")).toBe("Sacramento at Denver: 225 or fewer points");
    expect(kalshiTitle("Arsenal vs Chelsea: Total Goals", "Over 2.5")).toBe("Arsenal vs Chelsea: 3 or more goals");
    expect(kalshiTitle("Arsenal vs Chelsea: Total Goals", "Under 0.5 goals")).toBe("Arsenal vs Chelsea: no goals");
    expect(kalshiTitle("Arsenal vs Chelsea: Total Goals", "Over 2 goals")).toBe("Arsenal vs Chelsea: more than 2 goals");
  });
  it("keeps anything else as question: outcome", () => {
    expect(kalshiTitle("Will it rain in NYC?", "Yes")).toBe("Will it rain in NYC?: Yes");
  });
});

describe("kalshiTitle: every Kalshi side reads as a sentence", () => {
  it("the No side of a total is the opposite count", () => {
    expect(kalshiTitle("Sacramento at Denver: Total Points", "Not Over 225.5 points")).toBe("Sacramento at Denver: 225 or fewer points");
  });
  it("a player's numbers", () => {
    expect(kalshiTitle("Nikola Jokic points", "Over 28.5")).toBe("Nikola Jokic: 29 or more points");
    expect(kalshiTitle("Nikola Jokic points", "Not Over 28.5")).toBe("Nikola Jokic: 28 or fewer points");
  });
  it("a spread", () => {
    expect(kalshiTitle("Packers at Lions spread", "Detroit -3.5")).toBe("Packers at Lions: Detroit to win by 4 or more");
    expect(kalshiTitle("Packers at Lions spread", "Not Detroit -3.5")).toBe("Packers at Lions: Detroit not to win by 4 or more");
    expect(kalshiTitle("Packers at Lions spread", "Green Bay +3.5")).toBe("Packers at Lions: Green Bay to win, or lose by 3 or less");
  });
  it("a winner named by its city, a draw, and the No side", () => {
    expect(kalshiTitle("Colts at Texans", "Houston")).toBe("Colts at Texans: Houston to win");
    expect(kalshiTitle("Colts at Texans", "Not Houston")).toBe("Colts at Texans: Houston not to win");
    expect(kalshiTitle("Juventus vs Udinese", "Not Juventus")).toBe("Juventus vs Udinese: Juventus not to win");
    expect(kalshiTitle("Arsenal vs Chelsea", "Tie")).toBe("Arsenal vs Chelsea: a draw");
    expect(kalshiTitle("Arsenal vs Chelsea", "Not Tie")).toBe("Arsenal vs Chelsea: not a draw");
  });
  it("the No side of a +spread", () => {
    expect(kalshiTitle("Packers at Lions spread", "Not Green Bay +3.5")).not.toMatch(/Not Green Bay/);
  });
  it("Kalshi soccer totals end in \"scored\"", () => {
    expect(kalshiTitle("Swansea vs Bolton: Total Goals", "Not Over 3.5 goals scored")).toBe("Swansea vs Bolton: 3 or fewer goals");
    expect(kalshiTitle("Viking vs Feyenoord: Total Goals", "Over 4.5 goals scored")).toBe("Viking vs Feyenoord: 5 or more goals");
  });
  it("college basketball: \"Point Total\" and one team's total", () => {
    expect(kalshiTitle("Bucknell vs UMBC: Point Total", "Over 122.5 points")).toBe("Bucknell vs UMBC: 123 or more points");
    expect(kalshiTitle("Bucknell vs UMBC: Point Total", "Not Over 161.5 points")).toBe("Bucknell vs UMBC: 161 or fewer points");
    expect(kalshiTitle("Houston vs Alabama: Team Total", "Houston over 79.5 points")).toBe("Houston vs Alabama: Houston to score 80 or more points");
    expect(kalshiTitle("Houston vs Alabama: Team Total", "Not Houston over 79.5 points")).toBe("Houston vs Alabama: Houston to score 79 or fewer points");
    // a half's winner (live Dec 10)
    expect(kalshiTitle("Ararat-Armenia vs Nijmegen: First Half Winner", "Not Ararat-Armenia wins 1st Half")).toBe("Ararat-Armenia vs Nijmegen: Ararat-Armenia not to win the 1st half");
    expect(kalshiTitle("Ararat-Armenia vs Nijmegen: First Half Winner", "Nijmegen wins 1st Half")).toBe("Ararat-Armenia vs Nijmegen: Nijmegen to win the 1st half");
    expect(kalshiTitle("Ararat-Armenia vs Nijmegen: First Half Winner", "Tie")).toBe("Ararat-Armenia vs Nijmegen: a draw in the 1st half");
    expect(kalshiTitle("Ararat-Armenia vs Nijmegen: Second Half Winner", "Not Tie")).toBe("Ararat-Armenia vs Nijmegen: not a draw in the 2nd half");
    // a 0.5 line asks whether the team scores at all (live Dec 9: "Slovan Bratislava 1 or more goals")
    expect(kalshiTitle("Slovan Bratislava vs Shakhtar: Team Total", "Slovan Bratislava over 0.5 goals")).toBe("Slovan Bratislava vs Shakhtar: Slovan Bratislava to score");
    expect(kalshiTitle("Slovan Bratislava vs Shakhtar: Team Total", "Not Slovan Bratislava over 0.5 goals")).toBe("Slovan Bratislava vs Shakhtar: Slovan Bratislava not to score");
    expect(kalshiTitle("Slovan Bratislava vs Shakhtar: Team Total", "Shakhtar under 0.5 goals")).toBe("Slovan Bratislava vs Shakhtar: Shakhtar not to score");
    expect(kalshiTitle("Slovan Bratislava vs Shakhtar: Team Total", "Shakhtar over 2.5 goals")).toBe("Slovan Bratislava vs Shakhtar: Shakhtar to score 3 or more goals");
    // live Dec 10: a half's team total read "Chicago vs Orlando: 1st Half Team Total: Not Chicago over 61.5 points"
    expect(kalshiTitle("Chicago vs Orlando: 1st Half Team Total", "Not Chicago over 61.5 points")).toBe("Chicago vs Orlando: Chicago to score 61 or fewer points in the 1st half");
    expect(kalshiTitle("Chicago vs Orlando: 2nd Half Team Total", "Orlando over 55.5 points")).toBe("Chicago vs Orlando: Orlando to score 56 or more points in the 2nd half");
    expect(kalshiTitle("Wales vs Portugal: First Half Team Total", "Wales over 0.5 goals")).toBe("Wales vs Portugal: Wales to score in the 1st half");
  });
  it("a half's total", () => {
    expect(kalshiTitle("Houston vs Alabama: 1st Half Total", "Over 79.5 points")).toBe("Houston vs Alabama: 80 or more points in the 1st half");
    expect(kalshiTitle("Houston vs Alabama: 1st Half Total", "Not Over 79.5 points")).toBe("Houston vs Alabama: 79 or fewer points in the 1st half");
    expect(kalshiTitle("Arsenal vs Chelsea: 2nd Half Total", "Over 1.5 goals scored")).toBe("Arsenal vs Chelsea: 2 or more goals in the 2nd half");
  });
  it("yes/no questions stay as they are", () => {
    expect(kalshiTitle("Denmark vs. Norway: Red Card Shown", "Yes")).toBe("Denmark vs. Norway: Red Card Shown: Yes");
  });
  it("both teams to score reads as the Polymarket card does", () => {
    // live Dec 10: "Bielefeld vs Kaiserslautern: BTTS: Both Teams To Score"
    expect(kalshiTitle("Bielefeld vs Kaiserslautern: BTTS", "Both Teams To Score")).toBe("Bielefeld vs Kaiserslautern: both teams to score");
    expect(kalshiTitle("Bielefeld vs Kaiserslautern: BTTS", "Not Both Teams To Score")).toBe("Bielefeld vs Kaiserslautern: at least one team not to score");
    expect(kalshiTitle("Denmark vs. Norway: Both Teams to Score", "Yes")).toBe("Denmark vs. Norway: both teams to score");
    expect(kalshiTitle("Denmark vs. Norway: Both Teams to Score", "No")).toBe("Denmark vs. Norway: at least one team not to score");
  });
});
