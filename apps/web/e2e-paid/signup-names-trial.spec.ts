// Start trial while signed out goes through sign-up (Plans.tsx #32). That page said "free, no card" and nothing about the plan just
// picked, one screen before a checkout that asks for a card (Dec 23). It now names the plan and the trial; the plain sign-up is unchanged.
import { expect, test } from "./fixtures";

test("at 440 px: Start trial on Pro opens a sign-up page that names the Pro trial, and never says no card", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  await page.getByTestId("start-trial-pro").click();
  await expect(page).toHaveURL(/\/signup\?next=/);
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
  await expect(page.getByTestId("signup-wall")).toHaveText("Create your account, then start your Pro trial.");
  const main = page.locator("main");
  await expect(main).toContainText("the first 7 days are free");
  await expect(main).not.toContainText(/no card/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scroll").toBeLessThanOrEqual(440);
});

test("the plain sign-up page keeps its own words", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.locator("main")).toContainText("free, no card");
  await expect(page.getByTestId("signup-wall")).toHaveCount(0);
});
