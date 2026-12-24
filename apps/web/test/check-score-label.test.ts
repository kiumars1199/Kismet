// A check result showed a big "74 out of 100" with nothing saying what it scores (Dec 24). It now has a name and one line on how to read
// it, and that line says nothing the formula (one tap away, "Why this number?") doesn't.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCORE_FORMULA, SCORE_LABEL, SCORE_MEANS } from "@/lib/check/score";

describe("check result: the score has a name", () => {
  it("names the number and says how to read it", () => {
    expect(SCORE_LABEL).toBe("Price score, out of 100");
    expect(SCORE_MEANS).toBe("50 is a fair price. Higher is a better price than bets like this usually get.");
  });
  it("the short line only repeats the formula's own words", () => {
    expect(SCORE_FORMULA).toContain("50 means the price is fair");
    expect(SCORE_FORMULA).toContain("higher means a better price than bets like this usually get");
    expect(SCORE_MEANS).not.toMatch(/win|profit|value|guarantee|should/i);
  });
  it("the result card shows both, and no bare \"out of 100\"", () => {
    const src = readFileSync("components/check/CheckClient.tsx", "utf8");
    expect(src).toContain("{SCORE_LABEL}");
    expect(src).toContain("{SCORE_MEANS}");
    expect(src).not.toContain(">out of 100<");
  });
});
