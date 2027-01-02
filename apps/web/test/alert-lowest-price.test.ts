// Dec 31: a 1% bet (an Oscar long shot) opened the price alert filled in with 1%, "This would alert you right away: pick a lower one", and 1% is the lowest.
import { expect, it } from "vitest";
import { targetFor } from "@/components/alerts/AlertsView";
import type { Market } from "@/lib/types";

const at = (ask: number) => { const side = { ask, side_index: 0 }; return { best: side, sides: [side, side] } as unknown as Market; };

it.each([[0.01, null], [0.005, null], [0.02, 0.01], [0.03, 0.01], [0.5, 0.48], [1, null]] as [number, number | null][])("a bet at %s starts with the target %s", (ask, want) => {
  expect(targetFor(at(ask), 0)).toBe(want);
});
