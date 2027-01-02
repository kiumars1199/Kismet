// After "Create account" or "Email me a sign-in link" the form is replaced by "Check your email", and focus fell to the top of the page
// (Dec 28, accessibility review): with a screen reader the press was followed by silence. The card's heading now takes the focus.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("email link sent: focus is on Check your email; a reload brings the card back without taking focus", async ({ page }) => {
  await page.goto("/signup");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(`said-${Date.now()}@example.com`);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).press("Enter");
  const h = page.getByRole("heading", { name: "Check your email" });
  await expect(h).toBeVisible({ timeout: 30_000 });
  await expect(h).toBeFocused();
  expect(await h.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role="status"]')), "Tab goes on inside the card").toBe(true);

  await page.reload();
  await expect(h).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await expect(h).not.toBeFocused();
});

test("password account created: focus is on Check your email", async ({ page }) => {
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(`saidpw-${Date.now()}@example.com`);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  const h = page.getByRole("heading", { name: "Check your email" });
  await expect(h).toBeVisible({ timeout: 30_000 });
  await expect(h).toBeFocused();
});
