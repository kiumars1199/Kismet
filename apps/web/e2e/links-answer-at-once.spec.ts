// On a slow connection a tap on "Alert me", "Check this bet" or the Check / Parlay switch showed nothing until the next page had come
// (Dec 28). The next page's shape is now up right after the tap, as for a bet's own page. On a quick connection nothing flashes in between.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

const slow = (page: Page) => page.route(/[?&]_rsc=/, async (route) => {
  if (!route.request().headers()["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 3_000));
  await route.continue().catch(() => {});
});

for (const [from, name, url] of [
  ["/m/6417673", "Alert me", /\/alerts$/],   // the bet's id is in the address for a moment only: the page cleans it as the alert window opens
  ["/m/6417673", "Check this bet", /\/check\?m=6417673/],
  ["/check", "Check a parlay", /\/check\/combo/],
  ["/combos", "Check a bet", /\/check$/],
  ["/settings", "Go to Alerts", /\/alerts$/],
] as const) {
  test(`${from}: a tap on "${name}" shows the page opening at once`, async ({ page }) => {
    await slow(page);
    await page.goto(from);
    const link = page.getByRole("main").getByRole("link", { name }).first();
    await expect(link).toBeVisible();
    await page.waitForTimeout(1_000);
    await link.click({ noWaitAfter: true });
    await expect(page.getByTestId("opening")).toBeVisible({ timeout: 1_000 });
    await expect(page).toHaveURL(url, { timeout: 15_000 });
    await expect(page.getByTestId("opening")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    if (name === "Alert me") await expect(page.getByRole("dialog", { name: "New alert" })).toBeVisible();   // the bet came along
  });
}

test("quick connection: the page opens with nothing in between", async ({ page }) => {
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    const w = window as unknown as { saw: number };
    w.saw = 0;
    new MutationObserver(() => { if (document.querySelector("[data-testid=opening]")) w.saw++; }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("main").getByRole("link", { name: "Check a parlay" }).click();
  await expect(page).toHaveURL(/\/check\/combo/);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { saw: number }).saw)).toBe(0);
});
