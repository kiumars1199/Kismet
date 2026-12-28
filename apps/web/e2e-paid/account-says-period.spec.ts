// After checkout the Account page named the plan and not the period (Dec 28): someone who meant monthly and got yearly could not tell
// until the charge. It now says "Billed monthly" or "Billed yearly".
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function buy(page: Page, plan: "pro" | "premium", monthly: boolean) {
  const email = `period-${plan}-${Date.now()}@example.com`;
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  if (monthly) await page.getByTestId("period-monthly").click();
  await expect(page.getByTestId(`start-trial-${plan}`)).toHaveAttribute("href", new RegExp(`${plan}_${monthly ? "monthly" : "yearly"}$`));
  await page.getByTestId(`start-trial-${plan}`).click();
  await expect(page).toHaveURL(/\/signup\?next=/, { timeout: 30_000 });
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
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 90_000 });   // the mock checkout pays and comes back
}

for (const [plan, monthly, name, words] of [["pro", true, "Pro", "Billed monthly"], ["premium", false, "Premium", "Billed yearly"]] as const) {
  test(`${name}, ${monthly ? "monthly" : "yearly"}: the Account page says "${words}"`, async ({ page }) => {
    test.setTimeout(180_000);
    await buy(page, plan, monthly);
    await expect(page.getByTestId("plan-name")).toHaveText(name, { timeout: 60_000 });
    const period = page.getByTestId("plan-period");
    await expect(async () => { await page.reload(); await expect(period).toContainText(words, { timeout: 5_000 }); }).toPass({ timeout: 60_000 });
    await expect(period).toHaveText(`${words} after the trial`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  });
}

test("a Free account shows no billing period", async ({ page }) => {
  const email = `period-free-${Date.now()}@example.com`;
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
  await expect(page.getByTestId("plan-name")).toHaveText("Free");
  await expect(page.getByTestId("plan-period")).toHaveCount(0);
});
