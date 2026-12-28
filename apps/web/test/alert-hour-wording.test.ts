// The ready-made "Closing soon" alert is set to 1 hour, and its line on Alerts read "closes in 1 hours or less" (Dec 28).
import { expect, it } from "vitest";
import { describe as line } from "@/components/alerts/AlertsView";
import { PRESETS } from "@/lib/alerts-presets";
import type { AlertRule } from "@/lib/repo/types";

const closing = (threshold: number | null, market_id: string | null = null) =>
  line({ kind: "closing_soon", threshold, market_id, query: null } as AlertRule);

it("the ready-made Closing soon alert says an hour", () => {
  const p = PRESETS.find((x) => x.rule.kind === "closing_soon")!;
  expect(closing(p.rule.threshold)).toBe("When any bet in My list closes in an hour or less");
});

it("any other number keeps its hours", () => {
  expect(closing(6, "m1")).toBe("When this bet closes in 6 hours or less");
  expect(closing(null)).toBe("When any bet in My list closes in 6 hours or less");
});
