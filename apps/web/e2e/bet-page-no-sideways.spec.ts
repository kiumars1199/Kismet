// A Polymarket bet's own page was 4 px wider than an iPhone 375 px wide (SE, 13 mini), so it slid sideways (Dec 28): the bar with the bet
// button reached past the page's edges.
import { expect, test } from "@playwright/test";

for (const width of [320, 375, 390, 440, 820]) {
  test(`${width} px wide: a bet's page and its drawer fit, and the bet bar runs edge to edge`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.goto("/m/6417673");
    const bar = page.getByTestId("bet-bar");
    await expect(bar).toBeVisible();
    expect(await wide()).toBe(0);
    const b = (await bar.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
    if (width < 768) expect(b.width).toBe(width);
    await page.goto("/markets?m=6417673");
    await expect(page.getByRole("dialog").getByTestId("bet-bar")).toBeVisible();
    expect(await wide()).toBe(0);
  });
}
