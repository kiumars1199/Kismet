// "How it works" on a slow connection (Dec 28): its button and links showed nothing after a tap until the next page had loaded.
// Same cure as the homepage's button (landing-cta-opening.spec.ts): the next page's shape is up right after the tap.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

const slow = (re: RegExp) => async ({ page }: { page: import("@playwright/test").Page }) => {
  await page.route(re, async (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    await new Promise((r) => setTimeout(r, 3_000));
    await route.continue().catch(() => {});
  });
};

for (const [name, re, url, heading] of [
  ["See today's bets, free", /\/signup(\?|$)/, /\/signup$/, "Create your free account"],
  ["See plans", /\/pricing(\?|$)/, /\/pricing$/, null],
  ["See how bets did live", /\/results(\?|$)/, /\/results$/, null],
] as const) {
  test(`slow connection: a tap on "${name}" shows the page opening at once`, async ({ page }) => {
    await slow(re)({ page });
    await page.goto("/about");
    const link = page.getByRole("article").getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await page.waitForTimeout(1_000);
    await link.click({ noWaitAfter: true });
    const opening = page.getByTestId("opening");
    await expect(opening).toBeVisible({ timeout: 1_000 });
    await expect(page.getByRole("navigation").getByRole("link", { name: "Pricing" }).last(), "the bottom bar stays in reach").toBeVisible();
    await expect(page).toHaveURL(url, { timeout: 15_000 });
    if (heading) await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(opening).toHaveCount(0);
  });
}

test("fast connection: the sign-up page opens with nothing in between", async ({ page }) => {
  await page.goto("/about");
  await page.waitForLoadState("networkidle");
  let shown = false;
  await page.exposeFunction("sawOpening", () => { shown = true; });
  await page.evaluate(() => new MutationObserver(() => { if (document.querySelector("[data-testid=opening]")) (window as unknown as { sawOpening: () => void }).sawOpening(); }).observe(document.body, { childList: true, subtree: true }));
  await page.getByTestId("about-cta").click();
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(shown, "no placeholder flashed").toBe(false);
});
