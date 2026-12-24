// Finishing setup with no connection (Dec 24): the save failed and the page still moved on, onto the browser's own "no internet" page,
// with setup not saved. It now stays on the step, says so, and the same button works once the connection is back.
import { expect, test, type Page } from "./fixtures";

const OFFLINE = "You're offline. Check your connection, then tap again.";

async function signUpToOnboarding(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("offline password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "NFL", exact: true })).toContainText("open", { timeout: 60_000 });
}

test("440 px, last step with no connection: Show my list stays on setup and says so; back online, the same tap opens the list", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpToOnboarding(page, `ob-off-${Date.now()}@example.com`);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  const show = page.getByRole("button", { name: "Show my list" });
  await expect(show).toBeVisible();

  await context.setOffline(true);
  await show.click();
  await expect(page.getByRole("alert").filter({ hasText: OFFLINE })).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding/);                        // not the browser's error page
  await expect(page.getByRole("heading", { name: "How Kismet works" })).toBeVisible();
  await expect(show).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  await context.setOffline(false);
  await show.click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 60_000 });
  const id = (await (await page.request.get("/api/me")).json()).user.id as string;
  const rows = await (await page.request.get(`/e2e-mock/supabase/rest/v1/profiles?user_id=eq.${id}&select=onboarded_at`, { headers: { authorization: "Bearer e2e-service", apikey: "e2e-service" } })).json();
  expect(rows[0]?.onboarded_at, "setup was saved on the second tap").toBeTruthy();
});

test("Skip setup with no connection: the same", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpToOnboarding(page, `ob-off-skip-${Date.now()}@example.com`);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page.getByRole("alert").filter({ hasText: OFFLINE })).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding/);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 60_000 });
});
