// Jan 2: "Password changed" → Go to Today → Back showed the empty form again, and saving there answered "Open the reset link from your
// email again." The person who had just succeeded was told, in effect, that they had not.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const PASS = "a long password 1", NEW_PASS = "another long password 2";
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;

test("Back to the reset page after the password was saved says 'Password changed', not an empty form", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `rback-${Date.now()}.a.very.long.first.name.and.surname@alongcompanynameexample.com`;
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASS);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await page.goto((await inbox(page, email))!);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await page.request.post("/api/auth/signout", { headers: { origin: new URL(page.url()).origin } });
  await page.setExtraHTTPHeaders({ "x-e2e-device": `rback-${Date.now()}` });

  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
  await page.goto((await inbox(page, email))!);
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "a long address stays on the screen").toBeLessThanOrEqual(0);
  await page.getByLabel("New password").fill(NEW_PASS);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });

  await page.getByRole("link", { name: /Go to Today|Continue where you left off/ }).first().click();
  await page.waitForURL((u) => !u.pathname.includes("reset-password"), { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.goBack();
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("reset-changed")).toBeVisible({ timeout: 30_000 });   // the server's own card, once its answer is in
  await expect(page.getByRole("button", { name: "Save new password" })).toHaveCount(0);
});
