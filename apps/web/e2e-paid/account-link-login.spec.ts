// "Change or cancel your plan" on Contact (and the account link on Refunds, Terms, Privacy) sent a signed-out visitor to "Create your
// free account" (Jan 1). Only someone with an account has a plan to cancel: it goes to Log in, and signed in, straight to the account.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out: the account link on Contact opens Log in, not Sign up", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 440, height: 956 } });
  const page = await ctx.newPage();
  await page.goto("/contact");
  await page.getByRole("link", { name: /Change or cancel your plan/ }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/log in/i);
  for (const path of ["/refunds", "/terms", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "account page" }).first()).toHaveAttribute("href", "/login?next=%2Faccount");
  }
  await ctx.close();
});

test("signed in: the same link lands on the account page", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `contact-link-${Date.now()}@example.com`;
  await page.goto("/login");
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
  await page.goto("/contact");
  await page.getByRole("link", { name: /Change or cancel your plan/ }).click();
  await expect(page).toHaveURL(/\/account$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/account/i);
});
