// Jan 2: a signed-in Free member read "New here? Your first 7 days are free…" under every plan button. Their account is known not to
// have had its trial, so the line says it without the question. A signed-out visitor, who may have had one, still reads "New here?".
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed in on Free: the trial line under the plan buttons does not ask 'New here?'; signed out it still does", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setExtraHTTPHeaders({ "x-e2e-device": `tn-${Date.now()}` });
  await page.goto("/pricing");
  await expect(page.getByTestId("trial-note-pro")).toHaveText(/^New here\? Your first 7 days are free, then \$[\d.,]+ a year\. Cancel anytime\.$/);

  const email = `tn-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/\/onboarding/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });

  await page.goto("/pricing");
  for (const id of ["pro", "premium"]) await expect(page.getByTestId(`trial-note-${id}`)).toHaveText(/^Your first 7 days are free, then \$[\d.,]+ a year\. Cancel anytime\.$/);
  await expect(page.getByText("New here?")).toHaveCount(0);
  await page.getByTestId("period-monthly").click();
  await expect(page.getByTestId("trial-note-pro")).toHaveText(/^Your first 7 days are free, then \$[\d.,]+ a month\. Cancel anytime\.$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
