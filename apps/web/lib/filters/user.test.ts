import { describe, expect, it } from "vitest";
import { IDS_MAX, defaultState } from "./state";
import { parse, serialize } from "./url";
import { resolveUserFilters, savedKeys } from "./user";

const ctx = { favorites: ["weather", "sports.nfl"], saved: "a~1" };
const mine = { ...defaultState(), watchlisted_only: true };

describe("resolveUserFilters", () => {
  it("turns favorites_only into topics; the server gets fav=1 only as a marker beside those topics (Free first-screen fallback)", () => {
    const s = resolveUserFilters({ ...mine, favorites_only: true }, ctx);
    expect(s.topics).toEqual(["weather", "sports.nfl"]);
    expect(s.favorites_only).toBe(true);
    expect(s.watchlisted_only).toBeUndefined();
    expect(s.ids).toEqual(["a~1"]);   // Jan 1: the server lists and counts only these
  });
  it("no marker without topics (nothing to filter by)", () => {
    expect(resolveUserFilters({ ...defaultState(), favorites_only: true }, { ...ctx, favorites: [] }).favorites_only).toBeUndefined();
  });
  it("leaves state alone when no user filter is on", () => {
    const s = resolveUserFilters(defaultState(), ctx);
    expect([s.topics, s.ids]).toEqual([undefined, undefined]);
  });
  it("My list only with nothing saved asks for no bet, not for all of them", () => {
    expect(parse(serialize(resolveUserFilters(mine, { ...ctx, saved: "" }))).ids).toEqual(["none"]);
  });
  it("with many saved, the newest, and the link keeps them", () => {
    const s = resolveUserFilters(mine, { ...ctx, saved: Array.from({ length: IDS_MAX + 5 }, (_, i) => `kalshi:T${i}~0`).join(",") });
    expect([s.ids!.length, s.ids!.at(-1)]).toEqual([IDS_MAX, `kalshi:T${IDS_MAX + 4}~0`]);
    expect(parse(serialize(s)).ids).toEqual(s.ids);
  });
  it("savedKeys: the side saved, from an old row's snapshot too, or none", () => {
    expect(savedKeys([
      { market_id: "a", side_index: 1, snapshot: null },
      { market_id: "b", side_index: null, snapshot: { saved_side: 0 } },
      { market_id: "c", side_index: null, snapshot: null },
    ])).toBe("a~1,b~0,c");
  });
});
