// Jan 2: on the smallest phones (320 px) the Compare plans heading "$119.99/yr" was one pixel wider than its column and broke
// mid-word: "$119.99/y" / "r". The price stays whole, inside its column, for both periods.
import { expect, test } from "./fixtures";

for (const width of [320, 349]) {
  test(`Compare plans at ${width}px: each price in the heading is on one line, inside its column`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/pricing");
    await page.waitForLoadState("networkidle");
    for (const period of ["yearly", "monthly"] as const) {
      if (period === "monthly") await page.getByTestId("period-monthly").click();
      const prices = page.locator(`table.compare-fit thead th [data-price="${period}"]`);
      await expect(prices).toHaveCount(2);
      for (const price of await prices.all()) {
        await expect(price).toBeVisible();
        const fit = await price.evaluate((el) => {
          const tops = new Set([...el.getClientRects()].map((r) => Math.round(r.top)));
          return { lines: tops.size, inside: el.getBoundingClientRect().right <= el.closest("th")!.getBoundingClientRect().right + 0.5 };
        });
        expect(fit).toEqual({ lines: 1, inside: true });
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  });
}
