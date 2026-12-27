// The plan buttons on Pricing, on a slow connection (Dec 27): "Start trial" showed nothing for 5 s while the sign-up page loaded. Now the
// next page's shape is up right after the tap.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const [what, testid] of [["Start trial (Pro)", "start-trial-pro"], ["Start free", "start-free"]] as const) {
  test(`slow connection: ${what} shows the page opening at once, then the sign-up page`, async ({ page }) => {
    await page.goto("/pricing");
    await page.waitForLoadState("networkidle");
    // from here on, the site's own fetches of the sign-up page take 3 s
    await page.route(/\/signup(\?|$)/, async (route) => {
      if (route.request().resourceType() === "document") return route.continue();
      await new Promise((r) => setTimeout(r, 3_000));
      await route.continue().catch(() => {});
    });
    const button = page.getByTestId(testid).first();
    await button.scrollIntoViewIfNeeded();
    await button.click({ noWaitAfter: true });
    const landed = page.getByRole("heading", { level: 1 }).filter({ hasText: /Create your free account|Start your/ });
    // either the page was already fetched whole (it opens at once), or the placeholder is up within a second of the tap
    await expect(page.getByTestId("opening").or(landed).first()).toBeVisible({ timeout: 1_000 });
    await expect(page).toHaveURL(/\/signup/, { timeout: 15_000 });
    await expect(page.getByTestId("opening")).toHaveCount(0);
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  });
}
