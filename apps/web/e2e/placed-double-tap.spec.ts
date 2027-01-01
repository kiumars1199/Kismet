// Dec 31: a double tap on "I placed this" logged the bet, then hit "See My bets", which takes the button's place, and left Today.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("a double tap on 'I placed this' logs the bet once and stays on Today; 'See My bets' still opens it", async ({ page }) => {
  await page.goto("/?ven=kalshi");
  const card = page.locator('[data-kalshi="1"]').filter({ has: page.getByTestId("log-bet") }).first();
  const id = await card.getAttribute("data-market-id");
  const button = card.getByTestId("log-bet");
  await button.scrollIntoViewIfNeeded();
  const b = (await button.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  const done = page.locator(`[data-market-id="${id}"]`).getByTestId("log-bet-done");
  await expect(done).toContainText("Logged $");
  await page.waitForTimeout(800);   // longer than a double tap counts for, and long enough for a page to open
  await expect(done).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");

  await done.getByRole("link", { name: "See My bets" }).tap();
  await page.waitForURL(/\/bets$/);
  await expect(page.getByText("Open bets · 1")).toBeVisible();
});
