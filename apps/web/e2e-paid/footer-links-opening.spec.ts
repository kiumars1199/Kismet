// The footer's links on a slow connection (Dec 28). The legal pages are not fetched ahead, so a tap on "Terms" showed nothing at all
// until the page had loaded. Now the next page's shape is up right after the tap.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const [from, name, re, url] of [
  ["/", "Terms", /\/terms(\?|$)/, /\/terms$/],
  ["/pricing", "Privacy", /\/privacy(\?|$)/, /\/privacy$/],
  ["/check", "How it works", /\/about(\?|$)/, /\/about$/],
] as const) {
  test(`slow connection, ${from}: a tap on "${name}" in the footer shows the page opening at once`, async ({ page }) => {
    await page.route(re, async (route) => {
      if (route.request().resourceType() === "document") return route.continue();
      await new Promise((r) => setTimeout(r, 3_000));
      await route.continue().catch(() => {});
    });
    await page.goto(from);
    const link = page.getByRole("contentinfo").getByRole("link", { name, exact: true });
    await link.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1_000);
    await link.click({ noWaitAfter: true });
    const opening = page.getByTestId("opening");
    await expect(opening).toBeVisible({ timeout: 1_000 });
    await expect(page).toHaveURL(url, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(opening).toHaveCount(0);
    expect(await page.evaluate(() => scrollY), "the new page opens at its top").toBe(0);
  });
}

test("fast connection: a footer link opens its page with nothing in between", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Pricing", exact: true });
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1_500);   // in view: fetched ahead
  let shown = false;
  await page.exposeFunction("sawOpening", () => { shown = true; });
  await page.evaluate(() => new MutationObserver(() => { if (document.querySelector("[data-testid=opening]")) (window as unknown as { sawOpening: () => void }).sawOpening(); }).observe(document.body, { childList: true, subtree: true }));
  await link.click();
  await expect(page).toHaveURL(/\/pricing$/);
  await page.waitForTimeout(300);
  expect(shown, "no placeholder flashed").toBe(false);
});
