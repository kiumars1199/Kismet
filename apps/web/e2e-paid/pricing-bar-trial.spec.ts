// Pricing's sticky bar (Dec 24): a new visitor gets 7 days free and the cards say "Start trial", but the bar said "Get Pro · $119.99/yr".
import { expect, test } from "./fixtures";

test("signed out at 440 px: the bar that follows the cards names the trial, and the price is what comes after", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  await expect(page.getByRole("button", { name: "Start trial" }).or(page.getByRole("link", { name: "Start trial" })).first()).toBeVisible({ timeout: 30_000 });
  const bar = page.getByTestId("plans-sticky");
  await expect(async () => {
    await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 200);
    await expect(bar).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(bar).toContainText(/Start Pro trial · 7 days free/);
  await expect(bar).toContainText(/Then \$[\d.,]+\/(yr|mo)\./);
  await expect(bar).toContainText("Cancel anytime.");
  await expect(bar).not.toContainText("Get Pro");
  const b = await bar.getByRole("button").or(bar.getByRole("link")).first().boundingBox();
  expect(b!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
