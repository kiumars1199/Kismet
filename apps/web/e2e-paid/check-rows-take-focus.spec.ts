// Check a bet on a phone: Check puts the keyboard away by giving up the focus, and a tapped example is gone once there are rows. Either
// way the focus fell to the top of the page: with a keyboard attached or a screen reader, the way to the rows led back through the
// header (accessibility read, Jan 1). The first row found takes it.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("a tapped example: the first row found has the focus, and nothing scrolled for it", async ({ page }) => {
  await page.goto("/check");
  const chip = page.getByTestId("check-examples").getByRole("button").first();
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.tap();
  const first = page.locator("[data-check-hit]").first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await expect(first).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("typed words, then Enter: the keyboard's focus goes to the first row; someone typing on keeps their place", async ({ page }) => {
  await page.goto("/check");
  const chip = page.getByTestId("check-examples").getByRole("button").first();
  await expect(chip).toBeVisible({ timeout: 30_000 });
  const words = (await chip.textContent())!.trim();
  const box = page.locator("#check-q");
  await box.fill(words);
  await box.press("Enter");
  const first = page.locator("[data-check-hit]").first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await expect(first).toBeFocused();
  // back in the box before the next rows arrive: it is left alone
  await page.route("**/api/check/search**", async (route) => { await new Promise((r) => setTimeout(r, 1_200)); await route.continue(); });
  await box.fill(words);
  await box.press("Enter");
  await box.focus();
  await page.waitForTimeout(2_500);
  await expect(box).toBeFocused();
});
