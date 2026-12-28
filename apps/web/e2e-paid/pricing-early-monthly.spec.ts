// Pricing before its scripts are here (Dec 28). "Monthly" is then only a mark in the address, and the plan buttons still pointed at the
// yearly plan: Monthly, then Start trial, tapped in those seconds on a slow phone went on to sign-up and checkout for the YEARLY plan.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function slowScripts(page: import("@playwright/test").Page) {
  await page.route(/\.js(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, 6_000)); await route.continue().catch(() => {}); });
}

for (const [plan, name] of [["pro", "Pro"], ["premium", "Premium"]] as const) {
  test(`scripts still loading: Monthly, then ${name}'s Start trial, goes on with the monthly plan`, async ({ page }) => {
    await slowScripts(page);
    await page.goto("/pricing", { waitUntil: "domcontentloaded" });
    await page.getByTestId("period-monthly").click();
    await expect(page).toHaveURL(/#monthly$/);
    const early = page.getByTestId(`start-trial-${plan}-early-monthly`);
    await expect(early).toBeVisible();
    await expect(page.getByTestId(`start-trial-${plan}`)).toBeHidden();   // one button per plan, never two
    expect((await early.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await early.click();
    await expect(page).toHaveURL(new RegExp(`/signup\\?next=%2Fpricing%3Fstart%3D${plan}_monthly$`), { timeout: 30_000 });
  });
}

test("scripts still loading, Monthly not tapped: Start trial goes on with the yearly plan, as shown", async ({ page }) => {
  await slowScripts(page);
  await page.goto("/pricing", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("start-trial-pro-early-monthly")).toBeHidden();
  await page.getByTestId("start-trial-pro").click();
  await expect(page).toHaveURL(/\/signup\?next=%2Fpricing%3Fstart%3Dpro_yearly$/, { timeout: 30_000 });
});

test("scripts loaded: one button per plan, and it follows the switch", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-testid$='-early-monthly']")).toHaveCount(0);
  await page.getByTestId("period-monthly").click();
  await expect(page.getByTestId("start-trial-pro")).toHaveAttribute("href", /pro_monthly$/);
});
