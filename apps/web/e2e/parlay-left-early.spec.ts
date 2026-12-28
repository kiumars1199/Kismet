// Dec 28: "Add to parlay checker" on a bet's page, then Back before the parlay page had its answer (a weak signal): when it came, the bet's
// page took the parlay's address, so a refresh or a copied link opened the parlay page instead of the bet.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("a parlay page left before its bet was added leaves the next page's address alone", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((r) => { answer = r; });
  await page.route("**/api/check/leg", async (route) => { await held; await route.continue(); });
  await page.goto("/markets");
  const id = await page.locator("main [data-market-id]:visible").first().getAttribute("data-market-id");
  await page.goto(`/m/${id}`);
  const url = page.url();
  const asked = page.waitForRequest("**/api/check/leg");
  await page.locator('main a[href^="/check/combo?m="]:visible').first().click();
  await asked;
  await expect(page).toHaveURL(/\/check\/combo/);
  await page.goBack();
  await expect(page).toHaveURL(url);
  const got = page.waitForResponse("**/api/check/leg");
  answer();
  await got;
  await page.waitForTimeout(700);
  expect(page.url()).toBe(url);
});
