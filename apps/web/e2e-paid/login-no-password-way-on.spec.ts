// Day two (Dec 28): an account made with an email link or with Google has no password. Its owner, back on Log in, typed one anyway and got
// "Wrong email or password." however many times they tried, with nothing saying why or what to do. Under that message now is the way in
// that works for them. It shows after every refused password alike, so it says nothing about whether the address has an account.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function ready(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

test("a link-only account that tries a password is offered the email link, with the email kept", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `nopass-${Date.now()}@example.com`;
  await ready(page, "/signup");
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
  await page.context().clearCookies();   // the next day, signed out

  await ready(page, "/login");
  const help = page.getByTestId("no-password-yet");
  await expect(help).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a guess at a password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong email or password." })).toBeVisible({ timeout: 30_000 });
  await expect(help).toContainText("Signed up with an email link or Google? Then there's no password to type.");
  const way = help.getByRole("button", { name: "Email me a sign-in link" });
  expect((await way.boundingBox())!.height, "a full-size tap target").toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  await way.click();
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Email link" })).toBeFocused();   // not dropped with the line that was tapped
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await expect(help).toHaveCount(0);
  await expect(page.getByText("Wrong email or password.")).toHaveCount(0);
  // and that way works (a link asked for on Log in needs the 18+ box, as before)
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
});

test("the same line follows any refused password, and goes when the tab changes; Sign up never shows it", async ({ page }) => {
  await ready(page, "/login");
  const help = page.getByTestId("no-password-yet");
  await page.getByLabel("Email", { exact: true }).fill(`nobody-${Date.now()}@example.com`);
  await page.locator('input[type="password"]').fill("whatever 12345");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong email or password." })).toBeVisible({ timeout: 30_000 });
  await expect(help).toBeVisible();
  // a later message of another kind is not followed by it: "Forgot password?" with no way to send
  await page.route("**/api/auth/**", (r) => r.abort());
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't send the reset link." })).toBeVisible({ timeout: 30_000 });
  await expect(help).toHaveCount(0);
  await page.unroute("**/api/auth/**");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong email or password." })).toBeVisible({ timeout: 30_000 });
  await expect(help).toBeVisible();
  await page.getByRole("tab", { name: "Email link" }).click();
  await expect(help).toHaveCount(0);
  await page.getByRole("tab", { name: "Password" }).click();
  await expect(help).toHaveCount(0);

  await ready(page, "/signup");
  await page.getByLabel("Email", { exact: true }).fill(`new-${Date.now()}@example.com`);
  await page.locator('input[type="password"]').fill("short");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForTimeout(1_500);
  await expect(help).toHaveCount(0);
});
