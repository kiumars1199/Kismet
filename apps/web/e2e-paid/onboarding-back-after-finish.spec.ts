// Back from the list after finishing setup reopened setup at step 1 (Dec 28, interruption review), when the steps were taken at a
// person's pace: a second or two after a step opens, the router rewrites that history entry and drops setup's own count of its steps.
// Step 3 then folded away one entry instead of two. The count is now also kept in the tab's storage.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("finish setup slowly, then Back: setup does not reopen", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `onbfin-${Date.now()}@example.com`;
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
  await expect(page.getByRole("button", { name: /^NFL/ })).toContainText("open", { timeout: 60_000 });
  await page.getByRole("button", { name: /^NFL/ }).click();
  const bar = page.getByTestId("onboarding-bar");
  await bar.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/#step-2$/);
  await page.waitForTimeout(2_500);   // a person reads the step
  await bar.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/#step-3$/);
  await page.waitForTimeout(2_500);
  await bar.getByRole("button", { name: "Show my list" }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 60_000 });
  await page.waitForTimeout(2_000);

  await page.goBack({ waitUntil: "load" }).catch(() => {});
  await page.waitForTimeout(3_000);
  expect(new URL(page.url()).pathname, "Back from the list is not setup").not.toBe("/onboarding");
  await expect(page.getByText("Step 1 of 3")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("kismet:ob-depth")), "the count is not left behind").toBeNull();
});
