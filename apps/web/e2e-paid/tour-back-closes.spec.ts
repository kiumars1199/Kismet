// The first-run tour (Dec 28): Back, which is an iPhone's edge swipe, left Today half way through the tour. It ends the tour and stays on Today.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function newAccountOnToday(page: Page) {
  const email = `tour-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  await page.goto("/signup");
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
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/\/onboarding/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByTestId("tour")).toBeVisible({ timeout: 30_000 });
}

test("Back during the tour ends it and stays on Today", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccountOnToday(page);
  const tour = page.getByTestId("tour");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText(/^2 of/)).toBeVisible();
  await page.goBack();
  await expect(tour).toHaveCount(0);
  expect(new URL(page.url()).pathname, "still on Today").toBe("/");
  await page.reload();   // it counts as dismissed
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_500);
  await expect(tour).toHaveCount(0);
});

test("finishing the tour, then a tab: Back returns to Today", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccountOnToday(page);
  const tour = page.getByTestId("tour");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByText(/^2 of/)).toBeVisible();
  await tour.getByRole("button", { name: "Skip tour" }).click();
  await expect(tour).toHaveCount(0);
  await page.locator('nav[aria-label="Main"].fixed').getByRole("link", { name: "My bets" }).click();
  await expect(page).toHaveURL(/\/bets/, { timeout: 30_000 });
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
});
