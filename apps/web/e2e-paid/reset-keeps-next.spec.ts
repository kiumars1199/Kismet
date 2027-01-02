// Forgot password, on the way to a bet (Dec 28). Log in keeps the place (/login?next=...), the reset did not: after "Password changed"
// the only way on was "Go to Today", and the bet had to be found again.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const PASS = "a long password 1", NEW_PASS = "another long password 2";
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;

async function account(page: Page, email: string) {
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
}

test("forgot password from a bet's log-in: after the new password, Continue goes back to that bet", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `rnext-${Date.now()}@example.com`;
  await account(page, email);
  await page.setExtraHTTPHeaders({ "x-e2e-device": `rnext-${Date.now()}` });
  await page.goto(`/login?next=${encodeURIComponent("/check?m=6417673&side=1")}`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
  await expect(page.getByRole("status")).toContainText("we sent a reset link");
  const link = (await inbox(page, email))!;
  expect(link, "the email link itself is unchanged").toMatch(/next=%2Freset-password(&|$)/);
  await page.goto(link);
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("New password").fill(NEW_PASS);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });
  const on = page.getByTestId("reset-continue");
  await expect(on).toHaveText("Continue where you left off");
  expect((await on.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await page.getByRole("main").getByRole("link", { name: "Go to Today" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await on.click();
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/, { timeout: 30_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
});

test("forgot password from plain Log in: Go to Today, as before", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `rplain-${Date.now()}@example.com`;
  await account(page, email);
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
  await page.goto((await inbox(page, email))!);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("New password").fill(NEW_PASS);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("reset-continue")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: "Go to Today" })).toBeVisible();
});
