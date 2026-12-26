// A check result opened with a $100 stake ("A $100 bet brings back $124") while every card and the front page say what $10 pays (Dec 24).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cash } from "@/lib/format";

const src = readFileSync("components/check/CheckClient.tsx", "utf8");

describe("check a bet: the stake it opens with", () => {
  it("is $10, in the box and in the first lookup", () => {
    expect(src).toContain("export const DEFAULT_STAKE = 10;");
    expect(src).toContain("useState(String(DEFAULT_STAKE))");
    expect(src).toContain("stake: DEFAULT_STAKE");
    expect(src).not.toMatch(/useState\("100"\)|stake: 100\b/);
  });
  it("what it brings back is written to the cent, as the cards write it (\"$10 → $12.40\")", () => {
    expect(src).toContain("brings back {cash(r.payout)}");
    expect(cash(12.4)).toBe("$12.40");
    expect(cash(11.7647)).toBe("$11.76");
    expect(cash(20)).toBe("$20");
  });
});
