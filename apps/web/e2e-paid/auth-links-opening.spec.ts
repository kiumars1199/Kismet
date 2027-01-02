// Log in and Sign up in the header, and the "Log in" / "Sign up" switch under the form, on a slow connection (Dec 27): a tap showed
// nothing until the page had loaded. Now the page's shape is up right after the tap.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

/** From now on, the site's own fetches of `path` take 3 s (a full page load of it is not slowed). */
const slow = (page: Page, path: RegExp) => page.route(path, async (route) => {
  if (route.request().resourceType() === "document") return route.continue();
  await new Promise((r) => setTimeout(r, 3_000));
  await route.continue().catch(() => {});
});

test("header Log in from the homepage", async ({ page }) => {
  await slow(page, /\/login(\?|$)/);
  await page.goto("/");
  await page.waitForTimeout(1_500);
  await page.getByRole("banner").getByRole("link", { name: "Log in" }).click({ noWaitAfter: true });
  await expect(page.getByTestId("opening").or(page.getByRole("button", { name: "Log in", exact: true })).first()).toBeVisible({ timeout: 1_000 });
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeVisible();
});

test("under the sign-up form: Log in", async ({ page }) => {
  await slow(page, /\/login(\?|$)/);
  await page.goto("/signup");
  await page.waitForTimeout(1_500);
  await page.getByRole("main").getByRole("link", { name: "Log in" }).last().click({ noWaitAfter: true });
  await expect(page.getByTestId("opening").or(page.getByRole("button", { name: "Log in", exact: true })).first()).toBeVisible({ timeout: 1_000 });
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);
});

test("header Sign up from Check a bet", async ({ page }) => {
  await slow(page, /\/signup(\?|$)/);
  await page.goto("/check");
  await page.waitForTimeout(1_500);
  await page.getByRole("banner").getByRole("link", { name: "Sign up" }).click({ noWaitAfter: true });
  await expect(page.getByTestId("opening").or(page.getByRole("heading", { level: 1, name: "Create your free account" })).first()).toBeVisible({ timeout: 1_000 });
  await expect(page).toHaveURL(/\/signup\?next=%2Fcheck$/, { timeout: 15_000 });   // Check a bet goes along since Jan 2 (header-signup-keeps-bet.spec.ts)
  await expect(page.getByTestId("opening")).toHaveCount(0);
});
