// Jan 2: on Free the list of bets found said "Tap one to check it"; a tap to look, Back, and a tap on the one meant met "You've used
// today's free check." The line says it before the tap.
import { describe, expect, it } from "vitest";
import { foundText } from "@/components/check/CheckClient";

describe("the line over the bets found", () => {
  it("plans with no limit, and bets that do not use the check: as before", () => {
    expect(foundText(3)).toBe("3 bets found. Tap one to check it.");
    expect(foundText(1)).toBe("1 bet found. Tap it to check it.");
  });
  it("Free with today's check still there: the line says the check covers one", () => {
    expect(foundText(3, true)).toBe("3 bets found. Free checks one bet a day.");
  });
  it("one bet found: nothing to choose between, so nothing to warn about", () => {
    expect(foundText(1, true)).toBe("1 bet found. Tap it to check it.");
  });
  it("short enough for one line on the narrowest phone", () => {
    expect(foundText(25, true).length).toBeLessThanOrEqual(46);
  });
  it("every row locked behind a sign-up: the line says so instead of 'Tap it to check it'", () => {
    expect(foundText(1, false, true)).toBe("1 bet found. It opens after a free sign-up.");
    expect(foundText(3, true, true)).toBe("3 bets found. They open after a free sign-up.");
    expect(foundText(1)).toBe("1 bet found. Tap it to check it.");
    expect(foundText(25, true, true).length).toBeLessThanOrEqual(46);   // one line at 320 px, like the other wordings (review)
  });
});
