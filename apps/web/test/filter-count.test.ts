// Dec 27: All bets said "More filters (1)" with nothing chosen, and "(3)" after one Pays range.
import { expect, it } from "vitest";
import { countActive } from "@/components/screener/FilterPanel";
import { FilterState, type FilterInput } from "@/lib/filters/state";

const n = (f: FilterInput) => countActive(FilterState.parse(f), "markets");
it("counts what the person chose, each choice once", () => {
  expect(n({})).toBe(0);
  expect(n({ q: "fed" })).toBe(0);
  expect(n({ venue: "kalshi" })).toBe(1);
  expect(n({ pays_min: 1.5 })).toBe(1);
  expect(n({ pays_min: 1.5, pays_max: 2 })).toBe(1);
  expect(n({ pays_min: 1.5, pays_max: 2, win_prob_min: 0.55, win_prob_max: 0.8 })).toBe(2);
  expect(n({ closes_from: 1, closes_to: 2, volume_min: 10, volume_24h_min: 10, side: "yes" })).toBe(4);
  expect(n({ win_prob_min: 0 })).toBe(1);   // long shots shown
});
