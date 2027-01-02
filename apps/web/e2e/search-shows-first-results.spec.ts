// Jan 2: on a computer, a search made far down Today or All bets left the page where it was, several results in: the best match was out of sight above.
import { expect, test } from "@playwright/test";

for (const at of ["/", "/markets"]) test(`a search made far down ${at} starts at its first result`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(at);
  await expect(page.getByRole("main").getByRole("link").first()).toBeVisible();
  await expect.poll(async () => { await page.evaluate(() => scrollTo(0, 1500)); return page.evaluate(() => scrollY); }).toBeGreaterThan(400);
  const box = page.getByRole("combobox").first();
  await box.click();
  await box.fill("will");
  await box.press("Enter");
  await expect(page).toHaveURL(/[?&]q=will/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});
