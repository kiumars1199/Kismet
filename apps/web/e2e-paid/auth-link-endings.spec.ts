// Two endings of a sign-in that said the wrong thing, or nothing (Jan 1).
import { expect, test, type Page } from "./fixtures";

const PASS = "first password 1";
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;
const me = async (page: Page) => (await (await page.request.get("/api/me")).json()) as { user: { email: string } | null };

test.use({ viewport: { width: 440, height: 956 } });

test("a reset link tapped a second time before a password was set: the set-password page again, not Today with nothing said", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `reset-twice-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASS);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await page.goto((await inbox(page, email))!);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect.poll(async () => (await me(page)).user).toBeNull();

  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
  const link = (await inbox(page, email))!;
  await page.goto(link);
  await expect(page).toHaveURL(/\/reset-password$/);
  // the mail app's browser is closed here; the link in the email is tapped again
  await page.goto("/");
  await page.goto(link);
  const confirm = page.getByTestId("confirm-sign-in");
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect(page.getByLabel(/new password/i).first()).toBeVisible();
});

test("back from Google without finishing: says so, on the Password tab, and keeps the page they were headed for", async ({ page }) => {
  await page.goto("/auth/callback?next=%2Fpricing&error=access_denied&error_description=The+user+denied+access");
  await expect(page).toHaveURL(/\/login\?error=google-back&next=%2Fpricing$/);
  const main = page.getByRole("main");
  await expect(main.getByRole("alert").filter({ hasText: "Google" })).toContainText("Google sign-in wasn't finished. Try again, or use your email.");
  await expect(main).not.toContainText("That link didn't work");
});

// Jan 1: Google started from "Create your free account" and cancelled there landed on Log in.
test("back from Google without finishing, started from Sign up: back on Sign up, with the message and the page kept", async ({ page }) => {
  await page.goto("/auth/callback?next=%2Fpricing&from=signup&error=access_denied&error_description=The+user+denied+access");
  await expect(page).toHaveURL(/\/signup\?error=google-back&next=%2Fpricing$/);
  const main = page.getByRole("main");
  await expect(main.getByRole("alert").filter({ hasText: "Google" })).toContainText("Google sign-in wasn't finished. Try again, or use your email.");
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/Create/);
  // the Google button there says where it was started, so the next refusal comes back here too
  await expect(main.locator('form[action="/api/auth/google"] input[name="from"]')).toHaveValue("signup");
  await page.goto("/auth/callback?next=%2Fpricing&from=%2F%2Fevil.test&error=access_denied");
  await expect(page).toHaveURL(/\/login\?error=google-back&next=%2Fpricing$/);
});
