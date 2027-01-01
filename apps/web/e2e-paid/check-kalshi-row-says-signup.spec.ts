// Check a bet, signed out: a Kalshi row opens that bet's page, which asks for a free account first. Nothing on the row said so, and the
// page above it had just said a check is free (walk-through, Jan 1). The row says it; signed in, it says nothing.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out: a Kalshi row says it opens after a free sign-up, and the tap does go there; other rows say nothing", async ({ page }) => {
  await page.goto("/check");
  const chip = page.getByTestId("check-examples").getByRole("button").first();
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.click();
  const rows = page.locator("[data-check-hit]");
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  const kalshi = rows.filter({ has: page.getByTestId("check-hit-signup") });
  await expect(kalshi.first().getByTestId("check-hit-signup")).toHaveText("Opens after a free sign-up", { timeout: 15_000 });   // once the page knows nobody is signed in
  expect(await rows.count(), "not every row").toBeGreaterThan(await kalshi.count());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await kalshi.first().click();
  await expect(page).toHaveURL(/\/signup\?next=/, { timeout: 30_000 });
});
