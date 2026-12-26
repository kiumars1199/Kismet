// S6: Kelly sizing at the defaults (win chance 60%, price 50¢, no fee) gives full Kelly 20%.
import { expect, test } from "@playwright/test";

test("S6 Kelly calculator: q=0.6, p=0.5 gives 20%", async ({ page }) => {
  await page.goto("/tools");
  await page.getByRole("tab", { name: "Bet size" }).click();
  await expect(page.getByLabel("Win chance (%)")).toHaveValue("60");
  await expect(page.getByTestId("full-kelly")).toHaveText("20%");
});

test("the first calculator: what a $20 bet pays on Kalshi after its fee, and with American odds (Dec 24)", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/tools");
  await page.getByLabel("You bet").fill("20");
  await expect(page.getByTestId("payout-back")).toHaveText(/^\$28\.\d\d$/);   // 68% price: 20 / (0.68 + 0.07 x 0.68 x 0.32)
  await page.getByText("+150 odds", { exact: true }).click();
  await expect(page.getByTestId("payout-back")).toHaveText("$50.00");
  await expect(page.getByText("No fee counted.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
