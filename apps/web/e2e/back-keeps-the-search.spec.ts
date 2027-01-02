// Dec 28: search or pick a payout range, open another page, go Back. The box and the tab still said what was picked, over the unfiltered list.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });
const shown = (page: Page) => page.locator("main [data-market-id]:visible").evaluateAll((all) => all.slice(0, 5).map((e) => (e as HTMLElement).dataset.marketId));
const awayAndBack = async (page: Page) => {
  const url = page.url();
  await page.getByRole("navigation").getByRole("link", { name: "Parlay" }).last().click();
  await expect(page).toHaveURL(/\/combos/);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(page.locator("main [data-market-id]:visible").first()).toBeVisible();
  await page.waitForTimeout(500);   // a wrong list was there from the first moment, and stayed
};

test("All bets: a search is still the search after Back", async ({ page }) => {
  await page.goto("/markets");
  const all = await shown(page);
  const box = page.locator('main input[placeholder*="Search"]:visible').first();
  await box.fill("norway");
  await expect(page).toHaveURL(/q=norway/);
  await expect.poll(() => shown(page)).not.toEqual(all);
  await expect(page.locator("main")).toContainText(/\d+ bets match/);
  await box.blur();
  await page.waitForTimeout(800);
  const before = await shown(page);
  await awayAndBack(page);
  await expect(box).toHaveValue("norway");
  expect(await shown(page)).toEqual(before);
});

test("Today: the payout range picked is still the one listed after Back", async ({ page }) => {
  await page.goto("/");
  const all = await shown(page);
  await page.getByText("1.5–3x").first().click();
  await expect(page).toHaveURL(/x0=1\.5/);
  await expect.poll(() => shown(page)).not.toEqual(all);
  await page.waitForTimeout(800);
  const before = await shown(page);
  await awayAndBack(page);
  expect(await shown(page)).toEqual(before);
});

test("Today: after Show more, Back has the added bets and the same place (Jan 2)", async ({ page }) => {
  await page.goto("/?us=0&g=0&ps=25");
  const cards = page.getByTestId("bets-list").locator("[data-row]");
  await expect(cards).toHaveCount(25);
  await page.getByTestId("bets-list").getByRole("button", { name: /^Show more/ }).click();
  await expect.poll(() => cards.count()).toBeGreaterThan(25);
  const n = await cards.count();
  await cards.nth(n - 2).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const y = await page.evaluate(() => scrollY);
  await awayAndBack(page);
  await expect(cards).toHaveCount(n);
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(200);   // heights of cards far off the screen are estimates until drawn
});
