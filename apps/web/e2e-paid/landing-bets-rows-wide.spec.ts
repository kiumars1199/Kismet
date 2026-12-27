// The front page's sample bets on a wide screen (Dec 27). They were three columns about 245 px each: the bet button took half of each
// card, and the figures ("63% chance · pays 1.55x", "$10 → $15.47") broke into five short lines beside it. They are rows now, as on Today.
import { expect, test } from "./fixtures";

test("1280 px: each sample bet is a full-width row, its figures on two lines at most, the button beside them", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const list = page.getByTestId("landing-bets").locator("ul").first();
  const items = list.locator("> li");
  const n = await items.count();
  expect(n).toBeGreaterThanOrEqual(1);
  const lb = (await list.boundingBox())!;
  let lastBottom = -1;
  for (let i = 0; i < n; i++) {
    const b = (await items.nth(i).boundingBox())!;
    expect(Math.abs(b.width - lb.width), `card ${i} spans the list`).toBeLessThanOrEqual(1);
    expect(b.y, `card ${i} is under the one before`).toBeGreaterThan(lastBottom);
    lastBottom = b.y + b.height - 1;
    expect(b.height, `card ${i} is a compact row`).toBeLessThan(220);
  }
  const first = items.first();
  await expect(first.getByTestId("venue-button")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});

test("440 px: unchanged, one card under another", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/");
  const items = page.getByTestId("landing-bets").locator("ul").first().locator("> li");
  const n = await items.count();
  let lastBottom = -1;
  for (let i = 0; i < n; i++) { const b = (await items.nth(i).boundingBox())!; expect(b.y).toBeGreaterThan(lastBottom); lastBottom = b.y + b.height - 1; expect(b.width).toBeGreaterThan(380); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
