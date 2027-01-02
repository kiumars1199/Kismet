// The 404 page's tab title (Dec 24): "Page not found · Kismet" in the HTML, then "Market · Kismet" (or plain "Kismet") a moment after load.
import { expect, test } from "./fixtures";

for (const path of ["/nope-404", "/m/doesnotexist", "/event/zzz"]) {
  test(`${path}: the tab still says Page not found after the page has loaded, and the next page gets its own title`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    const res = await page.goto(path);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "This page doesn't exist" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(700);                       // the other title used to arrive about 200 ms after load
    await expect(page).toHaveTitle("Page not found · Kismet");

    await page.getByRole("link", { name: "Check a bet" }).first().click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(page).toHaveTitle("Check a bet · Kismet");
    await page.goBack();
    await expect(page).toHaveTitle("Page not found · Kismet");
  });
}
