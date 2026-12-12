// The Parlay list's sport chips: every sport in the list, the biggest first.
import { describe, expect, it } from "vitest";
import { sportsOf } from "@/app/combos/ParlayBuilder";

describe("sportsOf", () => {
  it("counts each sport once, biggest first, ties in list order", () => {
    expect(sportsOf([{ sport: "Tennis" }, { sport: "Soccer" }, { sport: "Soccer" }, { sport: "NBA" }])).toEqual([
      { label: "Soccer", n: 2 }, { label: "Tennis", n: 1 }, { label: "NBA", n: 1 },
    ]);
  });
  it("an empty list has no chips", () => expect(sportsOf([])).toEqual([]));
});
