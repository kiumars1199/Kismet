// Dec 29: Today read "BTC price on Dec 29, 2026 at 5pm EST? $47,000 or above". Kalshi's titles on Dec 29, every one of these.
import { describe, expect, it } from "vitest";
import { kalshiAbout, kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";

describe("a price, a temperature or a rate is named, not asked", () => {
  it.each([
    ["BTC price on Dec 29, 2026 at 5pm EST?", "$47,000 or above", "Bitcoin price on Dec 29, 2026 at 5pm EST: $47,000 or above", "Bitcoin price on Dec 29, 2026 at 5pm EST: Below $47,000"],
    ["Highest temperature in New York City on Dec 29, 2026?", "45° or below", "Highest temperature in New York City on Dec 29, 2026: 45° or below", "Highest temperature in New York City on Dec 29, 2026: Above 45°"],
    ["Highest temperature in New York City on Dec 29, 2026?", "46° to 47°", "Highest temperature in New York City on Dec 29, 2026: 46° to 47°", "Highest temperature in New York City on Dec 29, 2026: Not 46° to 47°"],
    ["EV market share in 2030?", "Above 10%", "EV market share in 2030: Above 10%", "EV market share in 2030: 10% or below"],
  ])("%s %s", (q, o, yes, no) => {
    expect(kalshiTitle(q, o)).toBe(yes);
    expect(kalshiTitle(q, `Not ${o}`)).toBe(no);
    expect(kalshiSideText(q, o)).toBe(yes.split(": ")[1]);
    expect(kalshiSideText(q, `Not ${o}`)).toBe(no.split(": ")[1]);
  });
  it("the path above the title uses the same words, and leaves a game or a question alone", () => {
    expect(kalshiAbout("BTC price on Dec 29, 2026 at 5pm EST?", "Not $47,000 or above")).toBe("Bitcoin price on Dec 29, 2026 at 5pm EST");
    expect(kalshiAbout("Philadelphia vs Sacramento", "Philadelphia")).toBe("Philadelphia vs Sacramento");
    expect(kalshiAbout("Who will the next Pope be?", "Luis Antonio Tagle")).toBe("Who will the next Pope be?");
  });
  it("a real question stays one", () => {
    expect(kalshiTitle("In what year will the next UK general election be held?", "2026")).toBe("In what year will the next UK general election be held? 2026");
    expect(kalshiTitle("Kevin Warsh out as Fed chair?", "Before Jan 1, 2027")).toBe("Kevin Warsh out as Fed chair? Before Jan 1, 2027");
    expect(kalshiTitle("How many people will visit?", "Above 5,000")).toBe("How many people will visit? Above 5,000");
  });
});
