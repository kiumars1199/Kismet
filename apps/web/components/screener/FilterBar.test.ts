import { describe, expect, it } from "vitest";
import { MULTI, barPatch, barValues, dayOf, multiLabel } from "./FilterBar";
import { todayHeading } from "@/lib/format";
import type { FilterState } from "@/lib/filters/state";

const win = { today: { closes_after_h: undefined, closes_within_h: 24 }, week: { closes_after_h: undefined, closes_within_h: 168 } };
const st = (topics?: string[]) => ({ topics, sort: { key: "roi", dir: "desc" } }) as unknown as FilterState;

describe("filter bar with saved topics", () => {
  it("one topic names it, 2+ read as 'Your topics', none is Everything", () => {
    expect(barValues(st(["sports.nfl"]), win).sport).toBe("t:sports.nfl");
    expect(barValues(st(["sports.nfl", "sports.ncaab"]), win).sport).toBe(MULTI);
    expect(barValues(st(), win).sport).toBe("");
  });
  it("Apply with the multi value leaves the topics alone", () => {
    const p = barPatch({ sport: MULTI, mult: "", date: "", from: "", to: "" }, win);
    expect("topics" in p || "categories" in p).toBe(false);
  });
});
describe("multiLabel", () => {
  it("Your topics (N) only for the saved topics; a hand-picked set is 'N topics'", () => {
    expect(multiLabel({ topics: ["a", "b"], favorites_only: true })).toBe("Your topics (2)");
    expect(multiLabel({ topics: ["a", "b"] })).toBe("2 topics");
    expect(multiLabel({ topics: ["a", "b", "c"], favorites_only: false })).toBe("3 topics");
  });
});
describe("todayHeading", () => {
  it("reads right for one", () => {
    expect(todayHeading(1)).toBe("Today's top bet");
    expect(todayHeading(5)).toBe("Today's top 5");
  });
});

describe("dayOf in the clock's zone", () => {
  const t = Date.parse("2026-12-12T03:00:00Z") / 1000;   // 10 pm the evening before in New York
  it("names the viewer's day, not the server's", () => {
    expect(dayOf(t, "America/New_York")).toBe("2026-12-11");
    expect(dayOf(t, "UTC")).toBe("2026-12-12");
    expect(dayOf(t, "Asia/Tokyo")).toBe("2026-12-12");
  });
  it("an unknown zone falls back to this runtime's day", () => expect(dayOf(t, "Not/AZone")).toMatch(/^\d{4}-\d{2}-\d{2}$/));
});
