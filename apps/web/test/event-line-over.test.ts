// The small event line over a bet's title on Check a bet (Dec 24): it repeated the title for about 3 bets in 10.
import { describe, expect, it } from "vitest";
import { eventLineOver } from "@/lib/format";

describe("eventLineOver", () => {
  it("nothing when the event is the title", () => {
    expect(eventLineOver("Colts vs. Texans", "Colts vs. Texans")).toBe("");
    expect(eventLineOver("colts vs. texans ", "Colts vs. Texans")).toBe("");
  });
  it("nothing when the title starts with or contains the event", () => {
    expect(eventLineOver("Miami (OH) vs. Kent State", "Miami (OH) vs. Kent State: 1H Moneyline")).toBe("");
    expect(eventLineOver("Colts vs. Texans - More Markets", "Colts vs. Texans: 1Q Moneyline")).toBe("");
  });
  it("the event when it says something the title does not", () => {
    expect(eventLineOver("Vikings vs. 49ers", "Spread: 49ers (-14.5)")).toBe("Vikings vs. 49ers");
    expect(eventLineOver("Highest temperature in Seattle on November 18?", "Will the highest temperature in Seattle be between 52-53°F on November 18?")).toBe("Highest temperature in Seattle on November 18?");
    expect(eventLineOver("Vikings vs. 49ers - More Markets", "Spread: 49ers (-14.5)")).toBe("Vikings vs. 49ers");
  });
});
