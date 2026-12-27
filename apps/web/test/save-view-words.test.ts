// Dec 27: All bets' filter sheet said "Couldn't save. Try again." to someone whose plan was full, and saved to "your presets" (the list is called Saved views).
import { expect, it } from "vitest";
import { PresetQuotaError, saveError } from "@/lib/presets";

it("a full plan says so; only a real failure says try again", () => {
  expect(saveError(new PresetQuotaError(1))).toBe("You can keep 1 saved view on your plan. Delete one or upgrade.");
  expect(saveError(new PresetQuotaError(25))).toContain("25 saved views");
  expect(saveError(new Error("offline"))).toBe("Couldn’t save. Try again.");
});
