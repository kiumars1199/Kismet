// The daily-limit card said "you've used it" and not when the next free check comes (Dec 24).
import { expect, test } from "./fixtures";

test("signed out at 440 px: after the day's one check, the card says when the next one opens", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check?m=6417673&side=0");
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  await page.goto("/check?m=6640103&side=0");
  const card = page.getByTestId("check-upgrade");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("check-next")).toHaveText(/^Your next free check opens (in about \d{1,2} hours|within the hour)\.$/, { timeout: 15_000 });
  await expect(card.getByRole("link", { name: "See plans" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
