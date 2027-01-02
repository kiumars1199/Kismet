// Pricing's X on a wide screen (Dec 27): it sat at the right end of the header's text column, which is the middle of the page, far from
// where a close button is looked for. It is in the page's top right corner there. On a phone it stays where it was, at the right edge.
import { expect, test } from "./fixtures";

test("wide screen: the X is at the page's top right corner, level with the top of the page's content", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/pricing");
  const x = page.getByRole("link", { name: "Close" });
  await expect(x).toBeVisible();
  const [box, art, h1] = [(await x.boundingBox())!, (await page.locator("article").first().boundingBox())!, (await page.getByRole("heading", { level: 1 }).boundingBox())!];
  expect(Math.abs(box.x + box.width - (art.x + art.width))).toBeLessThanOrEqual(2);   // the page's right edge, not the middle
  expect(box.x).toBeGreaterThan(1280 / 2 + 200);
  expect(box.y).toBeLessThanOrEqual(h1.y + h1.height);   // at the top, beside the title
  expect([box.width, box.height]).toEqual([44, 44]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});

test("phone: the X stays at the right edge above the title", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  const x = page.getByRole("link", { name: "Close" });
  await expect(x).toBeVisible();
  const [box, h1] = [(await x.boundingBox())!, (await page.getByRole("heading", { level: 1 }).boundingBox())!];
  expect(box.x + box.width).toBeGreaterThanOrEqual(420);
  expect(box.x + box.width).toBeLessThanOrEqual(440);
  expect(box.y + box.height).toBeLessThanOrEqual(h1.y + 1);   // above the title, as before
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
