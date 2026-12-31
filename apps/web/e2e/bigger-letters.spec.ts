// Dec 31: with the iPhone's text size at 200%, "Bet on Kalshi" covered the payout on Today's cards, and on a bet's page the chance ran off the screen.
import { expect, test, type Page } from "@playwright/test";

/** What a bigger text size does on an iPhone: the letters grow, the boxes with a fixed size don't. */
const grow = (page: Page, by: number) => page.evaluate((by) => {
  const all = [...document.querySelectorAll<HTMLElement>("body, body *")].filter((e) => e instanceof HTMLElement)
    .map((e) => { const s = getComputedStyle(e); return [e, parseFloat(s.fontSize), s.lineHeight] as const; });
  for (const [e, size, line] of all) {
    e.style.fontSize = `${size * by}px`;
    if (line.endsWith("px")) e.style.lineHeight = `${parseFloat(line) * by}px`;
  }
}, by);

for (const by of [1.5, 2]) {
  test(`letters at ${by * 100}%: the payout stays clear of the button, and a bet's page fits the screen`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?ven=kalshi");
    const card = page.locator('[data-kalshi="1"]').filter({ has: page.getByTestId("venue-button") }).first();
    await expect(card).toBeVisible();
    const href = await card.getByTestId("kalshi-open").getAttribute("href");
    await grow(page, by);
    const pays = (await card.locator('[data-slot="pays"]').boundingBox())!, button = (await card.getByTestId("venue-button").boundingBox())!;
    expect(pays.x + pays.width <= button.x + 1 || pays.y + pays.height <= button.y + 1).toBe(true);

    await page.goto(href!);
    const detail = page.getByTestId("kalshi-detail");
    await expect(detail).toBeVisible();
    await grow(page, by);
    const box = (await detail.boundingBox())!;
    for (const part of await detail.locator('[data-slot="pays"], [data-slot="price"], [data-slot="price-label"], nav a').all()) {
      const b = (await part.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}

// Pro's "$119.99/yr" ran off its card, "MOST POPULAR" lay over it, and the page scrolled sideways.
test("letters at 200%: the plans fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  const price = page.getByTestId("price-period-pro");
  await expect(price).toBeVisible();
  await grow(page, 2);
  const b = (await price.locator("..").boundingBox())!, badge = (await page.getByText("MOST POPULAR").boundingBox())!;
  expect(b.x + b.width).toBeLessThanOrEqual(390 - 20);
  expect(badge.y + badge.height).toBeLessThanOrEqual(b.y + 6);   // letters have room above them in their own line
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
