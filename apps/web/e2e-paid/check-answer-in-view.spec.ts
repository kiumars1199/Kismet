// Check a bet on a small phone (Dec 27): after a tap on a result row the answer started below the bottom of the screen (320x568) or
// under the tab bar (375x667), and the page did not move: it looked as if nothing had happened. The answer now comes into view.
// On a taller phone it already shows, and the page stays where it is.
import { expect, test, type Page } from "./fixtures";

const device = (page: Page, name: string) => page.setExtraHTTPHeaders({ "x-e2e-device": `${name}-${Date.now()}` });
async function tapFirstRow(page: Page) {
  await page.goto("/check");
  await page.getByLabel("Bet link or words").fill("colts");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const row = page.getByTestId("check-hits").locator("li").filter({ hasText: "Polymarket" }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator("button").click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
}
/** How much of the element shows above the phone's tab bar (82 px). */
const showing = (page: Page, sel: string) => page.evaluate((s) => innerHeight - 82 - document.querySelector(s)!.getBoundingClientRect().top, sel);

for (const [w, h] of [[320, 568], [375, 667]] as const) {
  test(`${w}x${h}: the result is brought into view, then the daily-limit card too`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await device(page, `in-view-${w}`);
    await tapFirstRow(page);
    await expect.poll(() => showing(page, '[aria-label="Check result"]')).toBeGreaterThanOrEqual(220);
    await expect(page.getByTestId("check-verdict-card")).toBeInViewport();
    expect(await page.evaluate(() => document.querySelector('[aria-label="Check result"]')!.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);   // not scrolled past its top

    // back to the rows and a second bet: the day's check is used, so this is the limit card
    await page.goBack();
    const second = page.getByTestId("check-hits").locator("li").filter({ hasText: "Polymarket" }).nth(1);
    await expect(second).toBeVisible({ timeout: 30_000 });
    await second.locator("button").click();
    await expect(page.getByTestId("check-upgrade")).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => showing(page, "[data-testid=check-upgrade]")).toBeGreaterThanOrEqual(150);
    await expect(page.getByTestId("check-upgrade").getByRole("link", { name: "See plans" })).toBeInViewport();
  });
}

test("440x956: the result already shows, and the page does not move", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await device(page, "in-view-440");
  await tapFirstRow(page);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
