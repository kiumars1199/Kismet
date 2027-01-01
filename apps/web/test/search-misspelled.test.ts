// Dec 31: misspellings the typo help doesn't reach, and the Super Bowl by its number, all found nothing.
import { afterEach, expect, test, vi } from "vitest";
import { asSearched } from "@/lib/search/spelling";
import { parse } from "@/lib/search/parse";

afterEach(() => void vi.useRealTimers());
const on = (day: string) => vi.useFakeTimers({ now: new Date(day), toFake: ["Date"] });

test.each([["gaints", "giants"], ["new york gaints", "new york giants"], ["49rs", "49ers"], ["forty niners", "49ers"], ["76rs", "76ers"],
  ["mavriks", "mavericks"], ["jackson dart", "jaxson dart"], ["jackson state", "jackson state"]])("%s is read as %s", (typed, read) => {
  expect(asSearched(typed)).toBe(read);
});

test("a misspelled topic is still the topic", () => {
  for (const q of ["intrest rates", "interst rate"]) expect(parse(q).topics).toEqual(parse("interest rates").topics);
  expect(parse("intrest rates").text).toEqual([]);
});

test("the coming Super Bowl by its number or year, and no other", () => {
  on("2026-12-31T12:00:00Z");
  for (const q of ["super bowl lxi", "superbowl lxi", "super bowl 61", "super bowl 2027", "superbowl 2027"]) expect(asSearched(q), q).toBe("super bowl");
  expect(asSearched("super bowl lxi winner")).toBe("super bowl winner");
  for (const q of ["super bowl lx", "super bowl 2028", "super bowl 50"]) expect(asSearched(q), q).toBe(q);
  on("2027-02-05T12:00:00Z");
  expect(asSearched("super bowl lxi")).toBe("super bowl");
  on("2027-03-02T12:00:00Z");
  expect(asSearched("super bowl lxii")).toBe("super bowl");
  expect(asSearched("super bowl lxi")).toBe("super bowl lxi");
});
