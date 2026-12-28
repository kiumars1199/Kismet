// "Check your email" is kept in the tab for 15 minutes, so a refresh finds it again. Once the link had been opened in that same tab it
// was still kept (Dec 28): Back from the app, or signing out and tapping Sign up, showed "We sent a sign-in link to… It works once and
// expires in 15 minutes" for a link that was already used.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("after the link is opened in the same tab, Sign up shows its form again, not the old email screen", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `wait-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  // still kept while waiting: a refresh finds the screen again
  await page.reload();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });

  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Skip setup" })).toBeEnabled({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("kismet:email-wait"))).toBeNull();

  // signed out again in this tab, then Sign up: the form, not "Check your email"
  await page.request.post("/api/auth/signout", { headers: { origin: new URL(page.url()).origin } });
  await page.goto("/signup");
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
});
