// T-adm1: campaign links, the pure parts: slug rules, the scan decision (dedupe + first touch) and "today" in a zone.
import { describe, expect, it } from "vitest";
import { campaignUrl, dayStart, displayUrl, isCampaignSlug, scanDecision, slugify, CampaignInput, SCAN_DEDUPE_S } from "./core";

describe("isCampaignSlug", () => {
  it("accepts short lowercase slugs with inner hyphens", () => {
    for (const s of ["purdue", "marc", "tiktok", "ab", "purdue-dorms", "iu-2026", "a1", "x".repeat(32)]) expect(isCampaignSlug(s), s).toBe(true);
  });
  it("rejects everything else", () => {
    for (const s of ["", "a", "x".repeat(33), "Purdue", "-purdue", "purdue-", "pur--due", "pur_due", "pur due", "pur.due", "../admin", "purdué", "%2e%2e", "j/purdue"])
      expect(isCampaignSlug(s), s).toBe(false);
  });
  it("is not fooled by non-strings", () => {
    expect(isCampaignSlug(undefined as unknown as string)).toBe(false);
    expect(isCampaignSlug(42 as unknown as string)).toBe(false);
  });
});

describe("slugify", () => {
  it("turns a name into a valid slug", () => {
    expect(slugify("Purdue dorms")).toBe("purdue-dorms");
    expect(slugify("Marc · Indiana")).toBe("marc-indiana");
    expect(slugify("  TikTok bio!! ")).toBe("tiktok-bio");
    expect(slugify("Café Ünïon")).toBe("cafe-union");
    expect(slugify("x".repeat(50))).toBe("x".repeat(32));
    expect(slugify("a very long campaign name that keeps going on")).toMatch(/^[a-z0-9-]{2,32}$/);
    expect(isCampaignSlug(slugify("a very long campaign name that keeps going on"))).toBe(true);
  });
  it("gives '' when nothing usable is left", () => {
    expect(slugify("!!!")).toBe("");
    expect(slugify("a")).toBe("");
  });
});

describe("CampaignInput (zod)", () => {
  it("trims the name and checks the slug", () => {
    expect(CampaignInput.parse({ name: "  Purdue dorms ", slug: "purdue" })).toEqual({ name: "Purdue dorms", slug: "purdue" });
    expect(CampaignInput.safeParse({ name: "", slug: "purdue" }).success).toBe(false);
    expect(CampaignInput.safeParse({ name: "x".repeat(61), slug: "purdue" }).success).toBe(false);
    expect(CampaignInput.safeParse({ name: "Purdue", slug: "Purdue" }).success).toBe(false);
    expect(CampaignInput.safeParse({ name: "Purdue", slug: "purdue", extra: 1 }).success).toBe(false);
  });
});

describe("links", () => {
  it("builds /j/<slug> on the site origin and a short display form", () => {
    expect(campaignUrl("https://kismetodds.com/", "purdue")).toBe("https://kismetodds.com/j/purdue");
    expect(displayUrl("https://kismetodds.com/j/purdue")).toBe("kismetodds.com/j/purdue");
    expect(displayUrl("http://localhost:3100/j/x1")).toBe("localhost:3100/j/x1");
  });
});

describe("scanDecision", () => {
  const base = { slug: "purdue", method: "GET", prefetch: false, lastScan: undefined, campaign: undefined };
  it("a first GET counts and sets the attribution cookie", () => {
    expect(scanDecision(base)).toEqual({ count: true, attribute: true });
  });
  it("a refresh of the same link within the dedupe window doesn't count again", () => {
    expect(scanDecision({ ...base, lastScan: "purdue", campaign: "purdue" })).toEqual({ count: false, attribute: false });
    expect(SCAN_DEDUPE_S).toBeGreaterThanOrEqual(120);
    expect(SCAN_DEDUPE_S).toBeLessThanOrEqual(600);
  });
  it("a different link counts, but the first link keeps the attribution (first touch)", () => {
    expect(scanDecision({ ...base, slug: "marc", lastScan: "purdue", campaign: "purdue" })).toEqual({ count: true, attribute: false });
  });
  it("a junk attribution cookie is replaced", () => {
    expect(scanDecision({ ...base, campaign: "NOT A SLUG" })).toEqual({ count: true, attribute: true });
  });
  it("HEAD and prefetches never count or attribute", () => {
    expect(scanDecision({ ...base, method: "HEAD" })).toEqual({ count: false, attribute: false });
    expect(scanDecision({ ...base, prefetch: true })).toEqual({ count: false, attribute: false });
  });
});

describe("dayStart", () => {
  it("is local midnight in the zone, as a UTC instant", () => {
    const at = Date.parse("2026-12-01T03:30:00Z");   // Nov 30, 22:30 in Indianapolis (UTC-5)
    expect(dayStart(at, "America/Indiana/Indianapolis")).toBe("2026-11-30T05:00:00.000Z");
    expect(dayStart(at, "UTC")).toBe("2026-12-01T00:00:00.000Z");
    expect(dayStart(at, "Asia/Kolkata")).toBe("2026-11-30T18:30:00.000Z");
  });
  it("handles a DST change day", () => {
    const at = Date.parse("2026-11-01T15:00:00Z");   // US clocks fell back at 2am local that morning
    expect(dayStart(at, "America/New_York")).toBe("2026-11-01T04:00:00.000Z");   // midnight was still EDT (UTC-4)
  });
  it("falls back to UTC for no zone or a bad one", () => {
    const at = Date.parse("2026-12-01T03:30:00Z");
    expect(dayStart(at, null)).toBe("2026-12-01T00:00:00.000Z");
    expect(dayStart(at, "Not/AZone")).toBe("2026-12-01T00:00:00.000Z");
  });
});
