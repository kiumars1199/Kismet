// Back while a slow check is "Looking it up…" (Dec 28, interruption review): the check was still used, but the page went on saying
// "Free plan: 1 check a day", and the next bet tapped met the limit unannounced. The count from the abandoned answer is now taken.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a check walked away from still counts on the page", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `leftback-${Date.now()}` });
  await page.route("**/api/check", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 4_000));
    await route.continue().catch(() => {});
  });
  await page.goto("/check?find=nfl");
  const row = page.getByTestId("check-hits").getByRole("button").first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("main")).toContainText("Free plan: 1 check a day");
  await row.click();
  await expect(page.getByText("Looking it up…")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("check-hits")).toBeVisible({ timeout: 15_000 });
  // the answer lands after they left it: no result is shown, but the line knows the check is used
  await expect(page.getByRole("main")).toContainText("Free plan: 0 checks left today", { timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Check result" })).toHaveCount(0);
  // and it is still so after a reload
  await page.unroute("**/api/check");
  await page.goto("/check");
  await expect(page.getByRole("main")).toContainText("Free plan: 0 checks left today", { timeout: 30_000 });
});
