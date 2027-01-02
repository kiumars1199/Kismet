// Dec 28: with a filter menu open on All bets (Topic, Pays, Chance, Return, Closes, Sort), Back (the edge swipe on an iPhone) left the page.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("All bets' filter menus: Back closes the menu and stays; a pick is undone by one Back", async ({ page }) => {
  await page.goto("/results");
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  const pills = page.getByRole("group", { name: "Quick filters" });
  const menu = (name: string) => page.getByRole("dialog", { name });
  for (const name of ["Pays", "Closes"]) {
    await pills.getByRole("button", { name }).tap();
    await expect(menu(name)).toBeVisible();
    await page.goBack();
    await expect(menu(name)).toBeHidden();
    await expect(page).toHaveURL(/\/markets$/);
  }
  await pills.getByRole("button", { name: "Closes" }).tap();
  await menu("Closes").getByRole("button", { name: /Next 6 hours/ }).tap();
  await expect(menu("Closes")).toBeHidden();
  await expect(page).toHaveURL(/\/markets\?/);
  await page.goBack();
  await expect(page).toHaveURL(/\/markets$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("All bets' Topic menu: Back closes it and keeps both topics picked in it", async ({ page }) => {
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  await page.getByRole("group", { name: "Quick filters" }).getByRole("button", { name: "Topic" }).tap();
  const menu = page.getByRole("dialog", { name: "Topic" });
  await menu.getByLabel(/NFL/).first().tap();
  await expect(page).toHaveURL(/nfl/);
  await menu.getByLabel(/Soccer/).first().tap();
  await expect(page).toHaveURL(/soccer/);
  const picked = page.url();
  await page.goBack();
  await expect(menu).toBeHidden();
  await page.waitForTimeout(500);
  expect(page.url()).toBe(picked);
});
