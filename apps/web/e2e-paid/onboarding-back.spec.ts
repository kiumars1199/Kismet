// Setup and the phone's own Back (Dec 24). Before: Back on step 2 left setup altogether; a refresh on step 3 dropped to step 1; and after
// finishing, Back from Today opened setup again. Now each step is its own Back stop, a refresh stays put, and finishing leaves no setup behind.
import { expect, test, type Page } from "./fixtures";

async function signUp(page: Page, email: string) {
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
}
const step = (page: Page, n: number) => expect(page.getByText(`Step ${n} of 3`)).toBeVisible({ timeout: 15_000 });
const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true });

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 440, height: 956 }); });

test("Back goes to the step before, forward comes back, and a refresh stays on the step", async ({ page }) => {
  test.setTimeout(240_000);
  await signUp(page, `ob-back-${Date.now()}@example.com`);
  await step(page, 1);
  await expect(next(page)).toBeEnabled({ timeout: 30_000 });
  const tile = page.locator("button[aria-pressed]").first();
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await next(page).click(); await step(page, 2);
  await next(page).click(); await step(page, 3);
  await page.goBack(); await step(page, 2);
  await expect(page).toHaveURL(/\/onboarding.*#step-2$/);
  await page.goBack(); await step(page, 1);
  await expect(page.locator("button[aria-pressed]").first()).toHaveAttribute("aria-pressed", "true");   // the pick is still there
  await page.goForward(); await step(page, 2);
  await page.reload(); await step(page, 2);
  // the page's own Back button after a refresh: nothing of ours is underneath, so it must not leave setup
  await expect(next(page)).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Back", exact: true }).click(); await step(page, 1);
  await expect(page).toHaveURL(/\/onboarding/);
});

test("after finishing, Back from Today does not reopen setup", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/pricing");   // where Back should end up
  await signUp(page, `ob-done-${Date.now()}@example.com`);
  await expect(next(page)).toBeEnabled({ timeout: 30_000 });
  await page.locator("button[aria-pressed]").first().click();
  await next(page).click(); await step(page, 2);
  await next(page).click(); await step(page, 3);
  await page.getByRole("button", { name: "Show my list" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible({ timeout: 60_000 });
  await page.goBack();
  await page.waitForTimeout(1_500);
  expect(new URL(page.url()).pathname, "Back from Today after setup").not.toBe("/onboarding");
  await expect(page.getByText(/Step \d of 3/)).toHaveCount(0);
});

test("skipping on the first step: Back from Today does not reopen setup either", async ({ page }) => {
  test.setTimeout(240_000);
  await signUp(page, `ob-skip-${Date.now()}@example.com`);
  await expect(page.getByRole("button", { name: "Skip setup" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible({ timeout: 60_000 });
  await page.goBack();
  await page.waitForTimeout(1_500);
  expect(new URL(page.url()).pathname).not.toBe("/onboarding");
});
