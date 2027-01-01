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

// A tap on a link to the page that failed (its own tab in the bar) changes no address, so the error stayed and the tap did nothing.
test("the error screen's heading has the focus, and the page did not scroll for it", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/e2e-mock/page-fails");
  const h = page.getByRole("heading", { level: 1, name: "Something went wrong on our side" });
  await expect(h).toBeVisible({ timeout: 30_000 });
  await expect(h).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press("Tab");   // the next stop is on this screen, not back at the logo
  expect(await page.evaluate(() => !!document.activeElement?.closest("main"))).toBe(true);
});

test("a tap on a link to the failed page itself tries again", async ({ page, context, baseURL }) => {
  await page.goto("/e2e-mock/page-fails");
  await expect(page.getByRole("heading", { name: ERROR })).toBeVisible({ timeout: 30_000 });
  // The tap itself must be all that happens: if the link were followed as well, the page would load afresh and this mark would go.
  await page.evaluate(() => {
    (window as unknown as { samePage?: boolean }).samePage = true;
    const a = Object.assign(document.createElement("a"), { href: "/e2e-mock/page-fails", textContent: "This page" });
    a.style.cssText = "position:fixed;top:0;left:0;z-index:9999;padding:12px";   // clear of the bar at the bottom
    document.body.append(a);
  });
  await context.addCookies([{ name: "page-ok", value: "1", url: baseURL! }]);
  await page.getByRole("link", { name: "This page" }).click();
  await expect(page.getByTestId("page-fine")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: ERROR })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
});
