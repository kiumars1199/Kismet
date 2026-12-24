// The line under Kismet's link in a search result or a shared link (Dec 24). The fallback every page without its own description gets said
// "Prediction-market analytics: which contracts are priced below how often bets like them have won": trader words, and a claim the Today page
// itself doesn't make on most days. It now says what Kismet does the way the front page does, and carries the disclaimer.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE_DESCRIPTION } from "@/lib/site";

describe("the site's fallback description", () => {
  it("says what Kismet does in a bettor's words", () => {
    expect(SITE_DESCRIPTION).toContain("most likely to win");
    expect(SITE_DESCRIPTION).toContain("what $10 pays");
    expect(SITE_DESCRIPTION).not.toMatch(/contract|prediction.market|edge|priced below/i);
  });
  it("promises nothing and carries the disclaimer", () => {
    expect(SITE_DESCRIPTION).toContain("Market analytics, not financial advice.");
    expect(SITE_DESCRIPTION).toContain("18+");
    expect(SITE_DESCRIPTION).not.toMatch(/guarantee|will win|profit|beat the/i);
  });
  it("fits a search result (about 160 characters shown)", () => expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(165));
  it("is the root layout's description", () => expect(readFileSync("app/layout.tsx", "utf8")).toContain("description: SITE_DESCRIPTION"));
  it("Check a bet is titled as the page is, and described by what it shows", () => {
    const src = readFileSync("app/check/page.tsx", "utf8");
    expect(src).toContain('title: "Check a bet"');
    expect(src).toContain("see the bet's chance, its price and what it pays");
    expect(src).not.toContain("better than usual");
  });
});
