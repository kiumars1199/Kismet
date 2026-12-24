// Dec 24: a button whose request got lost stayed on "Checking…" for ever. After 25 s it says so and can be pressed again.
import { expect, test } from "@playwright/test";

test("Check a bet: a search that never answers ends with the reason, and works again", async ({ page }) => {
  test.setTimeout(90_000);
  let dead = true;
  await page.route("**/api/check/search*", async (r) => { if (!dead) await r.continue(); });
  await page.goto("/check");
  const box = page.locator("#check-q");
  await box.fill("will");
  await box.press("Enter");
  await expect(page.getByText("Couldn't reach Kismet. Check your connection and try again.")).toBeVisible({ timeout: 40_000 });
  dead = false;
  const answered = page.waitForResponse((r) => r.url().includes("/api/check/search") && r.ok());
  await box.fill("will the");
  await box.press("Enter");
  await answered;
  await expect(page.getByText("Couldn't reach Kismet. Check your connection and try again.")).toHaveCount(0);
});
