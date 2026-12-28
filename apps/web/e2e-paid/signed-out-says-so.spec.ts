// The sign-in ends while Account is open, and a button there is tapped (Dec 28). It opened a bare "Welcome back" login form: no word
// that they had been signed out. Now it says so, as the same page opened fresh does, and comes back to Account.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Account, session gone, tap Download my data: Log in says You were signed out, and returns to Account", async ({ page, context }) => {
  test.setTimeout(180_000);
  const email = `gone-${Date.now()}@example.com`;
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
  await page.goto("/account?from=menu");
  await expect(page.getByTestId("account-email")).toHaveText(email);
  await page.waitForLoadState("networkidle");

  // the session is gone (it ran out); this page is still open
  await context.clearCookies({ name: /auth-token/ });

  const dl = page.getByText("Download (JSON file)");
  await dl.evaluate((el) => { el.closest("details")?.setAttribute("open", ""); });   // its section starts folded
  await dl.click();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%3Ffrom%3Dmenu&ended=1$/, { timeout: 60_000 });
  await expect(page.getByTestId("login-ended")).toBeVisible();
});
