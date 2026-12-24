// The line under Kismet's link in a search result or a shared link (Dec 24). The fallback every page without its own description gets said
// "Prediction-market analytics: which contracts are priced below how often bets like them have won": trader words, and a claim the Today page
// itself doesn't make on most days. It now says what Kismet does the way the front page does, and carries the disclaimer.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE_DESCRIPTION, llmsIntro } from "@/lib/site";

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

describe("/llms.txt: what an AI assistant tells a person Kismet is (Dec 24)", () => {
  it("describes the product the site describes: likely winners for casual bettors, not contracts for traders", () => {
    const t = llmsIntro("Kalshi");
    expect(t).toContain("is for people placing a bet or two, not traders");
    expect(t).toContain("the open Kalshi bets most likely to win at each payout");
    expect(t).toContain("what $10 pays after the fee");
    expect(t).not.toMatch(/contracts|crossing the spread|priced below|model level/i);
    expect(llmsIntro("Polymarket")).toContain("the open Polymarket bets");
  });
  it("keeps the compliance lines and promises nothing", () => {
    const t = llmsIntro("Kalshi");
    expect(t).toContain("The list is the same for everyone");
    expect(t).toContain("no personal advice, places no bets and holds no money");
    expect(t).toContain("Any single bet can lose.");
    expect(t).not.toMatch(/guarantee|will win|profit|beat the/i);
  });
  it("is what the route serves, with the disclaimer", () => {
    const src = readFileSync("app/llms.txt/route.ts", "utf8");
    expect(src).toContain("> ${llmsIntro(");
    expect(src).toContain("${DISCLAIMER}");
    expect(src).not.toContain("prediction-market traders");
  });
});

// Dec 24: the home-screen app's description still read "Bets priced below their true win chance, after fees."
describe("the web app manifest", () => {
  it("describes Kismet with the same plain sentence as the site", async () => {
    const { manifest } = await import("@/lib/pwa-manifest");
    const { SITE_DESCRIPTION } = await import("@/lib/site");
    expect(manifest().description).toBe(SITE_DESCRIPTION);
    expect(manifest().description).not.toMatch(/true win chance|after fees/);
  });
});
