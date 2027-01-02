// Check a bet, on a slow connection (Dec 27): the two buttons a free visitor is offered at the decisive moments, the sign-up button under
// a result and "See plans" on the daily-limit card, showed nothing until the next page had loaded. Now its shape is up right after the tap.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `check-opening-${Date.now()}` } });

/** From now on, the site's own fetches of `path` take 3 s (a full page load of it is not slowed). */
const slow = (page: Page, path: RegExp) => page.route(path, async (route) => {
  if (route.request().resourceType() === "document") return route.continue();
  await new Promise((r) => setTimeout(r, 3_000));
  await route.continue().catch(() => {});
});

test("under a result, the sign-up button; then on the daily-limit card, See plans", async ({ page }) => {
  await slow(page, /\/signup(\?|$)/);
  await slow(page, /\/pricing(\?|$)/);
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const signUp = page.getByTestId("check-signup").getByRole("link");
  await expect(signUp).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1_000);
  await signUp.click({ noWaitAfter: true });
  await expect(page.getByTestId("opening").or(page.getByRole("heading", { level: 1, name: "Create your free account" })).first()).toBeVisible({ timeout: 1_000 });
  await expect(page).toHaveURL(/\/signup$/, { timeout: 15_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);

  // the day's check is used: the other side of the same bet is a second check, so this is the limit card
  await page.goto("/check?m=6417673&side=0");
  const card = page.getByTestId("check-upgrade");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  await card.getByRole("link", { name: "See plans" }).click({ noWaitAfter: true });
  await expect(page.getByTestId("opening").or(page.getByRole("heading", { name: "See every bet" })).first()).toBeVisible({ timeout: 1_000 });
  await expect(page).toHaveURL(/\/pricing$/, { timeout: 15_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);
});
