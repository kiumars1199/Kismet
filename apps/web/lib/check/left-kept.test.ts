// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { keepLeft, keptLeft, LEFT_KEY } from "./left-kept";

const NOON = Date.UTC(2026, 11, 28, 12);

describe("checks left today, kept in the browser", () => {
  beforeEach(() => localStorage.clear());
  it("the same day and the same person: the number comes back", () => {
    keepLeft(0, "u1", NOON);
    expect(keptLeft("u1", NOON + 3_600_000)).toBe(0);
    keepLeft(1, null, NOON);
    expect(keptLeft(null, NOON)).toBe(1);
  });
  it("the next UTC day: nothing (the server's count starts again)", () => {
    keepLeft(0, "u1", NOON);
    expect(keptLeft("u1", Date.UTC(2026, 11, 28, 23, 59))).toBe(0);
    expect(keptLeft("u1", Date.UTC(2026, 11, 29, 0, 1))).toBeNull();
  });
  it("another person in this browser: nothing", () => {
    keepLeft(0, null, NOON);
    expect(keptLeft("u1", NOON)).toBeNull();   // signing up gives the account its own check
    keepLeft(0, "u1", NOON);
    expect(keptLeft("u2", NOON)).toBeNull();
    expect(keptLeft(null, NOON)).toBeNull();
  });
  it("a paid plan's answer (no number) clears it", () => {
    keepLeft(0, "u1", NOON);
    keepLeft(null, "u1", NOON);
    expect(localStorage.getItem(LEFT_KEY)).toBeNull();
  });
  it.each(["", "junk", "2026-12-28|u1|x", "2026-12-28|u1|-1", "2026-12-28|u1|1e3"])("%j in storage: nothing", (v) => {
    localStorage.setItem(LEFT_KEY, v);
    expect(keptLeft("u1", NOON)).toBeNull();
  });
});
