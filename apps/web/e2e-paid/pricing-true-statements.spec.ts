// Pricing said things the product does not do (independent read, Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out, 'Can I cancel any time?' leads to Log in, not to 'Create your free account'", async ({ page }) => {
  await page.goto("/pricing");
  const cancel = page.locator("details", { hasText: "Can I cancel any time?" });
  await cancel.locator("summary").click();
  await cancel.getByRole("link", { name: "account page" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/, { timeout: 30_000 });
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).not.toContainText(/Create/);
});

test("the plans say what the parlay builder takes, and the page still fits a phone", async ({ page }) => {
  await page.goto("/pricing");
  const main = page.getByRole("main");
  await expect(main).not.toContainText("as many bets as you like");
  await expect(main.getByText("Parlays: build your own, up to 6 bets").first()).toBeVisible();
  await expect(page.getByRole("row", { name: /Parlay builder/ })).toContainText("Up to 6 bets");
  await expect(page.getByRole("row", { name: /All open bets/ })).toContainText("Top 10 rows");   // the site setting, 10 unless changed
  const advice = page.locator("details", { hasText: "Is this betting advice?" });
  await advice.locator("summary").click();
  await expect(advice).toContainText("Free shows fewer of them");
  await expect(advice).not.toContainText("fewer of them, a little later");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
