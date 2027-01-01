// While a tapped link's page is on its way, its shape covers the old page. For Sign up and Log in that shape was the list of wide cards,
// which then collapsed into a narrow form (independent read, Jan 1). Those two get the form's shape; every other page keeps the list.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Pricing → Start trial on a slow connection: the shape of a form; Pricing from the homepage: the list as before", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/pricing");
  const start = page.getByTestId("start-trial-pro").first();
  await expect(start).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await page.route(/\/signup\?.*_rsc=|\/signup\?_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 2_500)); await route.continue(); });
  await start.click();
  const opening = page.getByTestId("opening");
  await expect(opening).toBeVisible({ timeout: 1_500 });
  const shape = opening.locator("[data-skeleton]");
  await expect(shape).toHaveAttribute("data-skeleton", "form");
  expect((await shape.boundingBox())!.width, "as wide as the form").toBeLessThanOrEqual(420);
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible({ timeout: 30_000 });
  await expect(opening).toHaveCount(0);

  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.route(/\/pricing\?_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 2_500)); await route.continue(); });
  await page.getByRole("link", { name: "See plans" }).click();
  const list = page.getByTestId("opening").locator("[data-skeleton]");
  if (await list.isVisible({ timeout: 1_500 }).catch(() => false)) await expect(list).not.toHaveAttribute("data-skeleton", "form");   // already fetched ahead: nothing to show
  await expect(page).toHaveURL(/\/pricing$/, { timeout: 30_000 });
});
