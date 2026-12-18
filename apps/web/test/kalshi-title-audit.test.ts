import { describe, expect, it } from "vitest";
import { kalshiTitle } from "@/lib/kalshiHome";

describe("kalshiTitle: audit, Dec 12", () => {
  it("a price question with ' at ' is not a game", () => {
    expect(kalshiTitle("Bitcoin price today at 5pm EST?", "Above $100,000")).toBe("Bitcoin price today at 5pm EST?: Above $100,000");
    expect(kalshiTitle("Highest temperature in NYC at noon", "75° or above")).toBe("Highest temperature in NYC at noon: 75° or above");
  });
  it("a spread question with a colon gets one colon", () => {
    expect(kalshiTitle("Packers at Lions: Spread", "Detroit -3.5")).toBe("Packers at Lions: Detroit to win by 4 or more");
    expect(kalshiTitle("Packers at Lions spread", "Detroit -3.5")).toBe("Packers at Lions: Detroit to win by 4 or more");
  });
  it("games still read as games", () => {
    expect(kalshiTitle("Colts at Texans", "Houston")).toBe("Colts at Texans: Houston to win");
    expect(kalshiTitle("Colts at Texans", "Colts")).toBe("Colts to beat Texans");
  });
});
