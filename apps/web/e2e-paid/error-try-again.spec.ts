// "Try again" on the 500 screen only drew again what the server had already sent, which was the failure: the same screen came straight
// back, however long the visitor waited (Jan 1). It now asks the server for the page again.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const ERROR = "Something went wrong on our side";

for (const how of ["opened directly", "reached by a tap"] as const) {
  test(`a page that failed on the server, ${how}: Try again brings it back once the cause is gone`, async ({ page, context, baseURL }) => {
    if (how === "opened directly") await page.goto("/e2e-mock/page-fails");
    else {
      await page.goto("/e2e-mock/page-fails?start=1");
      await expect(async () => {
        await page.getByRole("link", { name: "Open the page" }).click({ timeout: 2_000 });
        await expect(page.getByRole("heading", { name: ERROR })).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 45_000 });
    }
    await expect(page.getByRole("heading", { name: ERROR })).toBeVisible({ timeout: 30_000 });
    // still failing: the screen stays, with its button, and nothing loops
    await page.getByRole("button", { name: "Try again" }).click();
    await page.waitForTimeout(1_500);
    await expect(page.getByRole("heading", { name: ERROR })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
    // the cause is gone
    await context.addCookies([{ name: "page-ok", value: "1", url: baseURL! }]);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("page-fine")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: ERROR })).toHaveCount(0);
  });
}
