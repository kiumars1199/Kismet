// A password-reset link that no longer works (Dec 27). Before: the log-in page said "tap Email link to get a new one" and kept
// next=/reset-password, so that sign-in landed on "This page works only right after you open a password-reset link", whose only button
// ("Go to log in") sent a signed-in person back to Today. There was no way to a new password. Now the failed link says to use
// "Forgot password?", carries no destination, and a signed-in person on the reset page gets the new link in one tap.
import { expect, test, type Page } from "./fixtures";

const PASS = "first password 1";
const NEW_PASS = "second password 2";
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;
const me = async (page: Page) => (await (await page.request.get("/api/me")).json()) as { user: { email: string } | null };

test.use({ viewport: { width: 440, height: 956 } });

test("a used reset link: says to tap Forgot password, and a signed-in person can get a new link from the reset page", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const email = `reset-failed-${Date.now()}@example.com`;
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

  // ask for a reset link and use it up (open it, without setting a password)
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
  const link = (await inbox(page, email))!;
  await page.goto(link);
  await expect(page).toHaveURL(/\/reset-password$/);

  // the same link again, in a browser that isn't signed in: its own message, and no destination carried into the next sign-in
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 440, height: 956 } });
  const p2 = await other.newPage();
  await p2.goto(link);
  await expect(p2).toHaveURL(/\/login\?error=reset$/);
  const said = p2.getByRole("main").getByRole("alert").filter({ hasText: "password-reset link" });
  await expect(said).toContainText("That password-reset link didn't work. It may have expired or been used already. Type your email and tap “Forgot password?” to get a new one.");
  await expect(p2.getByRole("main")).not.toContainText("Email link” to get a new one");
  await other.close();

  // signed in, and the 15-minute marker of the link opened above is gone
  await page.context().clearCookies({ name: "me_reset" });
  await page.goto("/reset-password");
  await expect(page.getByTestId("reset-again")).toContainText(`You're signed in as ${email}`);
  await expect(page.getByRole("main").getByRole("link", { name: "Go to log in" })).toHaveCount(0);
  const send = page.getByTestId("reset-again-send");
  expect((await send.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.waitForLoadState("networkidle");
  await Promise.all([page.waitForResponse("**/api/auth/reset"), send.click()]);
  await expect(page.getByTestId("reset-again-sent")).toContainText(`We sent a reset link to ${email}`);

  // and that link does reach the form
  const fresh = (await inbox(page, email))!;
  expect(fresh).not.toBe(link);
  await page.goto(fresh);
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("New password").fill(NEW_PASS);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });
});
