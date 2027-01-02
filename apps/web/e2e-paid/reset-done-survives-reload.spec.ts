// "Password changed" was said by the form alone. A reload of that page (a phone does it by itself when the tab comes back), or Back to
// it, read "The link may have expired or been opened somewhere else" seconds after it had worked (Jan 1).
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const PASS = "a long password 1", NEW_PASS = "another long password 2";
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;

test("after the new password is saved, loading the page again still says 'Password changed'; a later reset link opens the form again", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `rdone-${Date.now()}@example.com`;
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
  await page.setExtraHTTPHeaders({ "x-e2e-device": `rdone-${Date.now()}` });

  const reset = async () => {
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
    await page.goto((await inbox(page, email))!);
    await expect(page).toHaveURL(/\/reset-password$/);
    await page.waitForLoadState("networkidle");
  };
  await reset();
  await page.getByLabel("New password").fill(NEW_PASS);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });

  await page.reload();
  const card = page.getByTestId("reset-changed");
  await expect(card.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await expect(page.getByText("may have expired")).toHaveCount(0);
  await expect(page.getByLabel("New password")).toHaveCount(0);   // it says what happened; it does not open the form again
  const go = card.getByRole("link", { name: "Go to Today" });
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  // the way to another link is still here (an older email opened now, or the new password mistyped)
  const again = card.getByTestId("reset-again-send");
  await expect(again).toHaveText("Email me a new reset link");
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await again.click();
  await expect(card.getByTestId("reset-again-sent")).toContainText(email, { timeout: 15_000 });

  // the next reset starts clean: the form, not the last one's "Password changed"
  // (the link just asked for, opened while still signed in)
  await page.goto((await inbox(page, email))!);
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect(page.getByLabel("New password")).toBeVisible();
  await expect(page.getByTestId("reset-changed")).toHaveCount(0);
});
