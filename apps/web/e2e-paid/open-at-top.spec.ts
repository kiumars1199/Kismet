// A page opened by a tap starts at its top (Dec 28). Scroll Home down a little (under about 75 px), tap Pricing: Pricing opened that
// far down, with the top bar cut off or gone.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const tabs = 'nav[aria-label="Main"].fixed';

for (const y of [24, 40, 70]) {
  test(`Home scrolled ${y}px, tap Pricing: Pricing opens at its top with the top bar whole`, async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await page.locator(tabs).getByRole("link", { name: "Pricing" }).click();
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect((await page.getByRole("banner").boundingBox())!.y).toBe(0);
  });
}

test("Back still returns to where you were, near the top or far down", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  for (const y of [50, 900]) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await page.locator(tabs).getByRole("link", { name: "Pricing" }).click();
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 30_000 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 10_000 }).toBe(y);
  }
});
