// A weekday alone names a day only near today (Dec 28): a saved game of three weeks ago read "Started Sat 4:30 PM", as if it were last Saturday.
import { describe, expect, it } from "vitest";
import { dayMonth, gameTime } from "@/lib/format";

const NOW = Date.UTC(2026, 11, 28, 12);
const at = (days: number) => NOW / 1000 + days * 86400;

describe("times that have passed", () => {
  it("within six days: the weekday and the hour, before or after now", () => {
    expect(gameTime(at(-2), NOW, "UTC")).toBe("Sat 12:00 PM");
    expect(gameTime(at(2), NOW, "UTC")).toBe("Wed 12:00 PM");
  });
  it("longer ago: the date", () => {
    expect(gameTime(at(-23), NOW, "UTC")).toBe("Dec 5");
    expect(gameTime(at(23), NOW, "UTC")).toBe("Jan 20");
  });
  it("most of a year away, either way: the year too", () => {
    expect(dayMonth(at(-400), NOW, "UTC")).toBe("Nov 23, 2025");
    expect(dayMonth(at(400), NOW, "UTC")).toBe("Feb 1, 2028");
    expect(dayMonth(at(-23), NOW, "UTC")).toBe("Dec 5");
  });
});
