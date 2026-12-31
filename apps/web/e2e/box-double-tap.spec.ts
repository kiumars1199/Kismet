// Dec 31: "+ Add a bet" tapped twice opened its box and shut it again: the second tap landed outside the box, which closes it.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("a double tap on '+ Add a bet' leaves its box open; a later tap outside still closes it", async ({ page }) => {
  await page.goto("/bets");
  const button = page.getByRole("button", { name: /Add a bet/ });
  await expect(button).toBeEnabled();
  const b = (await button.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  const box = page.getByRole("dialog", { name: "Add a bet" });
  await expect(async () => { if (!(await box.isVisible())) await page.touchscreen.tap(x, y); await expect(box).toBeVisible({ timeout: 500 }); }).toPass();   // until the page is ready for taps
  await page.waitForTimeout(700);
  await page.touchscreen.tap(x, 10);
  await expect(box).toBeHidden();

  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(700);
  await expect(box).toBeVisible();
});
