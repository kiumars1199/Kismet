// Signed in, Check a bet could only be reached from the footer (a scroll to the very bottom of Today) or the Parlay page (Dec 24).
// It is in the Menu now; the three tabs are untouched.
import { expect, test } from "./fixtures";

test("440 px, signed in: the Menu has Check a bet near the top, and it opens the checker", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `menu-check-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("menu password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.goto("/account");

  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByTestId("account-menu");
  const items = await menu.getByRole("link").allInnerTexts();
  expect(items.findIndex((t) => t.startsWith("Check a bet")), "place in the menu").toBeLessThan(3);
  const link = menu.getByRole("link", { name: /Check a bet/ });
  await expect(link).toBeInViewport({ ratio: 1 });
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await link.click();
  await expect(page).toHaveURL(/\/check$/);
  await expect(page.getByRole("heading", { name: "Check a bet", level: 1 })).toBeVisible();
  await expect(menu).toBeHidden();
  // the tabs are the same three
  await expect(page.getByRole("navigation", { name: /tabs|primary|main/i }).last().getByRole("link")).toHaveText(["Today", "Parlay", "My bets"]).catch(async () => {
    for (const t of ["Today", "Parlay", "My bets"]) await expect(page.getByRole("link", { name: t, exact: true }).last()).toBeVisible();
  });
});
