// The signed-out bottom bar (How it works · Pricing · Sign up) showed nothing after a tap until the page was there (Jan 1): on a slow
// connection that is seconds of a dead-looking button. The label lights at once and the page's shape follows, as on the signed-in tabs.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a tap on Pricing in the signed-out bar answers before the page arrives", async ({ page }) => {
  // the page is slow to come: every fetch of it waits, the one made ahead of the tap included
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route((u) => u.pathname === "/pricing", async (route) => { await held; await route.continue().catch(() => {}); });
  await page.goto("/how-it-works");
  const bar = page.locator("[data-tab-bar]");
  const pricing = bar.getByRole("link", { name: "Pricing" });
  await expect(pricing).toBeVisible();
  await expect(async () => {
    await pricing.click({ timeout: 2_000 });
    await expect(pricing.locator("[data-pending]")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("opening")).toBeVisible();
  await expect(bar).toBeVisible();   // the bar stays on top: another tab can still be tapped
  release();
  await expect(page).toHaveURL(/\/pricing$/, { timeout: 30_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
