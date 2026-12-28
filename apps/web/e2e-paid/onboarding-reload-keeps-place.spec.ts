// Reloading setup on step 2 (Dec 28, code review): the page first draws step 1, then the step in the address, and that was treated as
// a step change: it jumped to the top and moved focus to the heading. Only a real step change does that now.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 600 } });

test("reload on step 2: stays on step 2 and focus is not moved; Next still opens step 3 at its top with the heading focused", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `onbreload-${Date.now()}@example.com`;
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
  const bar = page.getByTestId("onboarding-bar");
  await expect(async () => {
    await bar.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/#step-2$/, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });

  await page.reload();
  await expect(page.locator("#onboarding-step")).toContainText("2 of 3", { timeout: 30_000 });
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => document.activeElement?.tagName), "focus was not moved to the heading").not.toBe("H1");

  await bar.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("#onboarding-step")).toContainText("3 of 3");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
