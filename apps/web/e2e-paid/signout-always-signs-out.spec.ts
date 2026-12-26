// Dec 26: when the account service does not answer, Sign out still signs this device out, and "Sign out everywhere" says the other
// devices are still signed in (it used to land on the home page as if it had worked).
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: /Email me a sign-(in|up) link/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: /Email me a sign-(in|up) link/ }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}
const sessionCookies = async (page: Page) => (await page.context().cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name) && c.value);

test("the account service is down at sign-out: this device is signed out; 'everywhere' says the others are not", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `signout-down-${Date.now()}-${Math.random()}` });
  const email = `signout-${Date.now()}+logoutdown@example.com`;

  // Sign out everywhere
  await signIn(page, email);
  expect((await sessionCookies(page)).length).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL(/\/login\?error=others$/, { timeout: 30_000 });
  await expect(page.getByRole("alert").filter({ hasText: "couldn't sign out your other devices" })).toContainText("You're signed out on this device");
  expect(await sessionCookies(page)).toEqual([]);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);   // signed out here: the wall, and Log in (they have an account)

  // Sign out (this device only)
  await signIn(page, email);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  expect(await sessionCookies(page)).toEqual([]);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
});
