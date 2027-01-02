// The result says which site its price is from, beside the bet (Jan 1, first-time visitor review): the homepage's card for a game is
// Kalshi's and the checker's was Polymarket's, with different numbers, and only the small print at the foot of the card said which.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the result names the site under its title, on one line, and agrees with the small print", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `names-site-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const line = page.getByTestId("check-yours");
  await expect(line).toHaveText("Your bet: Texans, on Polymarket US");   // this side's price is the Polymarket US quote
  await expect(page.getByTestId("check-venue")).toHaveText("Polymarket US price, incl. its fee");
  expect((await line.boundingBox())!.height, "one line at 440 px").toBeLessThan(30);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
