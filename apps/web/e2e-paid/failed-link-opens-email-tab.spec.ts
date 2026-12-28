// A sign-in link that failed (used already, expired, cut off) lands on Log in. The message told the person to tap "Email link" to get a
// new one (Dec 28): one more step, on a form that had opened on the password they may not have. The form now opens on "Email link".
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("failed link: Log in opens on Email link, says so in plain words, and one email sends a new link", async ({ page }) => {
  await page.goto("/login?error=link&next=%2Fpricing");
  const main = page.getByRole("main");
  await expect(main).toContainText("That link didn't work. It may have expired or been used already. Type your email to get a new one, or log in with your password.");
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  const email = `again-${Date.now()}@example.com`;
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });

  // the password is still one tap away
  await page.goto("/login?error=link");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Password" }).click();
  await expect(page.locator('input[type="password"]')).toBeVisible();
});

test("an ordinary Log in still opens on the password; so does a failed reset link", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("tab", { name: "Password" })).toHaveAttribute("aria-selected", "true");
  await page.goto("/login?error=reset");
  await expect(page.getByRole("tab", { name: "Password" })).toHaveAttribute("aria-selected", "true");
});
