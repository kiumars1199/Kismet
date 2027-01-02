import { describe, expect, it } from "vitest";
import { nearestPlan } from "@/components/screener/KalshiNearest";
import { defaultState } from "@/lib/filters/state";

describe("Kalshi never-empty plan", () => {
  it("soccer + today + a payout range loosens payout, then day, then sport, then everything", () => {
    const s = { ...defaultState(), topics: ["sports.soccer"], closes_from: 1, closes_to: 2, pays_min: 3 };
    const plan = nearestPlan(s);
    expect(plan.map((p) => p.kind)).toEqual(["payout", "later", "sports", "any"]);
    expect(plan[0]!.state.pays_min).toBeUndefined();
    expect(plan[0]!.state.topics).toEqual(["sports.soccer"]);
    expect(plan[1]!.state.closes_to).toBeUndefined();
    expect(plan[1]!.state.topics).toEqual(["sports.soccer"]);
    expect(plan[2]!.state.topics).toBeUndefined();
    expect(plan[2]!.state.closes_to).toBe(2);
    expect(plan.every((p) => p.state.venue === "kalshi" && p.state.page_size === 5)).toBe(true);
  });
  it("My list only with no saved bet open: any open bet, never the empty list again", () => {
    const plan = nearestPlan({ ...defaultState(), watchlisted_only: true, topics: ["sports.soccer"], pays_min: 3 });
    expect(plan.map((p) => p.kind)).toEqual(["any"]);
    expect([plan[0]!.state.watchlisted_only, plan[0]!.state.topics, plan[0]!.state.pays_min]).toEqual([undefined, undefined, undefined]);
  });
  it("nothing picked but a range: only the payout step", () => {
    expect(nearestPlan({ ...defaultState(), pays_min: 3 }).map((p) => p.kind)).toEqual(["payout"]);
  });
});
