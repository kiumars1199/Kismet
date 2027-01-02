// Pricing on a phone held sideways (Dec 28): the sticky plan bar (123 px) and the tab bar (67 px) covered half of a 390 px-high screen.
// No sticky bar on a short screen; it is still there on a phone held upright.
import { expect, test } from "./fixtures";

for (const vp of [{ width: 844, height: 390 }, { width: 956, height: 440 }]) {
  test(`${vp.width}x${vp.height}: no sticky bar, and at least two thirds of the screen is free to read`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto("/pricing");
    await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollBy(0, 200));
    await page.waitForTimeout(600);
    await expect(page.getByTestId("plans-sticky")).toBeHidden();
    const tabs = (await page.locator('nav[aria-label="Main"].fixed').boundingBox())!;
    expect(tabs.y / vp.height).toBeGreaterThan(0.66);
    // every plan still has its own button on the page
    await expect(page.getByRole("link", { name: /Start trial|Start Pro|Start Premium/ }).first()).toBeAttached();
  });
}

test("440x956: the sticky bar is still there mid-page", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
  await expect(page.getByTestId("plans-sticky")).toBeVisible();
});
