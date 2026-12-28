// Reloading Sign up wiped the half-filled form (Dec 28, interruption review): a phone reloads a tab by itself after a look at another
// app. The typed address and the chosen tab now come back; the password and the 18+ box never do.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("reload on Sign up keeps the email and the Email link tab; a fresh visit is empty", async ({ page }) => {
  await page.goto("/signup");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill("half@example.com");
  await page.getByRole("checkbox").check();

  await page.reload();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("half@example.com", { timeout: 30_000 });
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("checkbox")).not.toBeChecked();   // theirs to tick each time
  // the other form does not take it
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
  await expect(page.getByRole("tab", { name: "Password" })).toHaveAttribute("aria-selected", "true");
});

test("the password is never kept, and once the email is sent the form is not brought back over it", async ({ page }) => {
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(`draftpw-${Date.now()}@example.com`);
  await page.locator('input[type="password"]').fill("a long password 1");
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("a long password");
  await page.reload();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(/^draftpw-/, { timeout: 30_000 });
  await expect(page.locator('input[type="password"]')).toHaveValue("");

  await page.waitForLoadState("networkidle");
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => sessionStorage.getItem("kismet:auth-draft"))).toBeNull();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
});
