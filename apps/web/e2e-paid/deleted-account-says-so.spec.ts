// Deleting an account ended on the ordinary homepage with not a word that it had worked (Dec 27): it looked like a sign-out.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("after Delete permanently the homepage says the account is deleted; an ordinary visit says nothing", async ({ page }) => {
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

  await page.goto("/account");
  await page.getByRole("button", { name: "Delete account…" }).click();
  await page.getByLabel(`Type ${email} to confirm`).fill(email);
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/\/\?deleted=1/, { timeout: 30_000 });
  const note = page.getByTestId("deleted-notice");
  await expect(note).toBeVisible();
  await expect(note).toHaveText("Your account is deleted, with everything saved in it. Any subscription was canceled.");
  await expect(note).toBeInViewport();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();   // the homepage itself is all there under it
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(note).toBeHidden();
});
