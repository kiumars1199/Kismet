// Dec 24: My list had no way in of its own: you had to find a star on another page first.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

async function signUp(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("My list: search a team, tap the star, and the bet is on the list below", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUp(page, `list-search-${Date.now()}@example.com`);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);
  await page.goto("/watchlist");
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  const box = page.getByLabel("Search for a bet to save");
  await box.fill("texans");
  const hit = page.getByTestId("add-hit").filter({ hasText: "Colts at Texans: Houston to win" });
  await expect(hit).toContainText(/Kalshi · pays \d\.\d\dx/, { timeout: 30_000 });
  await hit.getByRole("button", { name: "Save" }).click();
  await expect(hit.getByRole("button", { name: "Saved" })).toBeVisible();
  const row = page.locator("li[data-row]");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Colts at Texans: Houston to win");
  await expect(row).toContainText(/82% when you saved it/);   // the price of that moment was kept (the sample game is over)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await box.fill("zzzz nothing");
  await expect(page.getByTestId("add-to-list").getByRole("status")).toHaveText("No open bets match those words. Try fewer or different words.");
  await page.reload();
  await expect(row).toHaveCount(1);
});
