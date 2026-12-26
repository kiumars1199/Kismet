import { expect, it } from "vitest";
import { kalshiTitle } from "@/lib/kalshiHome";

it("a rate decision says the change as a percentage, with Kalshi's own number beside it", () => {
  const t = (o: string) => kalshiTitle("Fed decision in January", o);
  expect(t("Cut 25bps")).toBe("Fed decision in January: Cut 0.25% (25 bps)");
  expect(t("Hike 50 bps")).toBe("Fed decision in January: Hike 0.5% (50 bps)");
  expect(t("Cut >25bps")).toBe("Fed decision in January: Cut more than 0.25% (>25 bps)");
  expect(t("Hike 50+ bps")).toBe("Fed decision in January: Hike 0.5% or more (50+ bps)");
  expect(t("Fed maintains rate")).toBe("Fed decision in January: Fed maintains rate");
  expect(t("25 bps cut")).toBe("Fed decision in January: 0.25% (25 bps) cut");
});
