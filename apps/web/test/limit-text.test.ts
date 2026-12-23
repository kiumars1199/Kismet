// Dec 23: a refused save said "Your plan allows 0": neither what, nor what to do.
import { expect, it } from "vitest";
import { limitText } from "@/lib/repo/server";

it("a plan's limit names the thing: none on Free, one, or many", () => {
  expect(limitText("alert_rules", 0)).toBe("Alerts come with Pro.");
  expect(limitText("dashboards", 0)).toBe("Dashboards come with Pro.");
  expect(limitText("presets", 1)).toBe("Your plan includes 1 saved view.");
  expect(limitText("alert_rules", 20)).toBe("Your plan includes 20 alerts.");
  expect(limitText("watchlist", 10)).toBe("Your plan includes 10 bets in My list.");
});
