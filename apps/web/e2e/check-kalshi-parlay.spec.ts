// The parlay checker on a phone (Dec 24): Kalshi bets, found while typing, checked together. It knew Polymarket bets only.
import { expect, test } from "@playwright/test";
import { asFree } from "./as-free";

test.use({ viewport: { width: 440, height: 956 } });

test("two Kalshi bets: found while typing, one chance, one payout, what $10 pays; a reload keeps them", async ({ page }) => {
  await asFree(page);
  await page.goto("/check/combo");
  const box = page.locator("#combo-q");
  for (const [i, words] of ["celtics", "texans"].entries()) {
    await box.fill(words);   // no tap on Add
    await page.getByTestId("combo-hits").getByRole("button").filter({ hasText: "Kalshi" }).first().click();
    await expect(page.getByTestId("combo-leg")).toHaveCount(i + 1);
  }
  await expect(page.getByTestId("combo-leg").first()).toContainText(/Kalshi price \d/);
  // Dec 24: with two bets in, the result card was an empty 690 px box around the button
  expect((await page.getByRole("region", { name: "Parlay result" }).boundingBox())!.height).toBeLessThan(300);
  await page.getByTestId("combo-check-btn").click();
  await expect(page.getByTestId("combo-chance")).toHaveText(/^\d+%$/);
  await expect(page.getByTestId("combo-mult")).toHaveText(/^\d+\.\d\dx$/);
  await expect(page.getByTestId("combo-ten")).toHaveText(/^\$\d+\.\d\d$/);
  await expect(page.getByTestId("combo-score")).toHaveCount(0);   // no past results of ours behind a Kalshi price
  await expect(page.getByTestId("combo-plain")).toContainText("Kalshi");
  await expect(page.getByTestId("combo-sites")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByTestId("combo-leg")).toHaveCount(2);
});

test("one Kalshi and one Polymarket bet: says a parlay is placed on one site", async ({ page }) => {
  await page.goto("/check/combo");
  for (const [words, site] of [["celtics", "Kalshi"], ["denmark", "Polymarket"]] as const) {
    await page.locator("#combo-q").fill(words);
    await page.getByTestId("combo-hits").getByRole("button").filter({ hasText: site }).first().click();
  }
  await expect(page.getByTestId("combo-sites")).toContainText("placed on one site");
});
