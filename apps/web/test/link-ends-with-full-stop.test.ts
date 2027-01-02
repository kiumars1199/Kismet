// Jan 2: a link pasted into a sentence keeps the sentence's last character in chat apps and mail ("…/m/6674492." or "(…/pricing)"),
// and the page said "This page doesn't exist".
import { describe, expect, it } from "vitest";
import { withoutSentenceEnd } from "@/lib/typed-address";

describe("a link that took the end of its sentence with it", () => {
  it("a bet, an event or a page: the same address without the punctuation", () => {
    expect(withoutSentenceEnd("/m/6674492.")).toBe("/m/6674492");
    expect(withoutSentenceEnd("/m/6674492)")).toBe("/m/6674492");
    expect(withoutSentenceEnd("/m/6674492).")).toBe("/m/6674492");
    expect(withoutSentenceEnd("/m/6674492%29")).toBe("/m/6674492");
    expect(withoutSentenceEnd("/m/kalshi%3AKXNFLGAME-26DEC01-X,")).toBe("/m/kalshi%3AKXNFLGAME-26DEC01-X");
    expect(withoutSentenceEnd("/event/1313371!")).toBe("/event/1313371");
    expect(withoutSentenceEnd("/pricing.")).toBe("/pricing");
    expect(withoutSentenceEnd("/Pricing?")).toBe("/Pricing");   // the capital is the next rule's (lowerCased)
    expect(withoutSentenceEnd("/check/combo;")).toBe("/check/combo");
  });
  it("an address that is fine, or not one of ours to tidy, is left alone", () => {
    for (const p of ["/", "/.", "/m/6674492", "/pricing", "/m/", "/m/.", "/api/check.", "/auth/callback.", "/llms.txt", "/favicon.ico", "/robots.txt.", "/_next/static/x.js", "/does-not-exist."]) {
      expect(withoutSentenceEnd(p), p).toBeNull();
    }
  });
});
