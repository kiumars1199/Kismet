// Dec 29: a search on Today was 370 px wide whatever the phone, so on one of 360 px (many Androids) "Cancel" was cut off and the page slid sideways.
import { expect, test } from "@playwright/test";

for (const width of [320, 360]) {
  test(`a search on Today fits a ${width}px phone, Cancel and all`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/?q=nfl");
    await expect(page.getByTestId("search-cancel")).toBeVisible();   // the page is still arriving: measured a moment early there was no box (Dec 30)
    const box = (await page.getByTestId("search-cancel").boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByTestId("search-cancel").click();
    await expect(page).not.toHaveURL(/q=/);
  });
}
