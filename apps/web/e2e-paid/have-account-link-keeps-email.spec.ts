// Jan 2: on "Check your email" after Create account, "log in with your password" opened Log in with an empty address.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("\"log in with your password\" on Check your email brings the address to Log in", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-e2e-device": `have-acct-${Date.now()}` });
  const email = `have-acct-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "log in with your password" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await expect(page.locator("input").and(page.getByLabel("Password", { exact: true }))).toHaveValue("");   // never the password

  // Back: the waiting screen is still there, with its address
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
});
