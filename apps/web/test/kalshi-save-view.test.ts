import { expect, it } from "vitest";
import { kalshiViewState } from "@/components/presets/KalshiViewLinks";
import { parse, serialize } from "@/lib/filters/url";

it("a Kalshi view is saved with the filters its list answers to, from its first page", () => {
  const saved = kalshiViewState(parse("ven=kalshi&q=lakers&t=sports.nba&x0=3&cw=24&v24=5000&pg=4"));
  expect(Object.fromEntries(serialize(saved))).toEqual(Object.fromEntries(serialize(parse("ven=kalshi&q=lakers&t=sports.nba&x0=3&cw=24"))));
});
