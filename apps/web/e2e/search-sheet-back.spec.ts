// Dec 28: on a phone the header search covers the page. Back (the edge swipe on an iPhone) left the page under it instead of closing the search.
import { expect, test, type Page } from "@playwright/test";

const box = (page: Page) => page.getByRole("combobox", { name: "Search markets" });
const start = async (page: Page) => {
  await page.goto("/results");
  await page.goto("/settings");
  await box(page).click();
  await box(page).fill("spurs");
  await expect(page.getByRole("option").first()).toBeVisible();
};

test.describe("phone", () => {
  test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

  test("Back closes the search and stays on the page; the next Back leaves", async ({ page }) => {
    await start(page);
    await page.goBack();
    await expect(box(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page).toHaveURL(/\/settings$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/results$/);
  });

  test("after Cancel, one Back leaves the page", async ({ page }) => {
    await start(page);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(box(page)).toHaveAttribute("aria-expanded", "false");
    await page.goBack();
    await expect(page).toHaveURL(/\/results$/);
  });

  test("a bet picked in it opens, and one Back returns to the page with the search closed", async ({ page }) => {
    await start(page);
    await page.getByRole("option").filter({ hasText: /San Antonio/ }).first().click();
    await expect(page).toHaveURL(/\/m\/kalshi/);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(box(page)).toHaveAttribute("aria-expanded", "false");
    await page.goBack();
    await expect(page).toHaveURL(/\/results$/);
  });

  test("words searched on All bets: one Back undoes the search, the next leaves", async ({ page }) => {
    await page.goto("/results");
    await page.goto("/markets");
    await box(page).click();
    await box(page).fill("texans");
    await box(page).press("Enter");
    await expect(page).toHaveURL(/\/markets\?q=texans/);
    await page.goBack();
    await expect(page).toHaveURL(/\/markets$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/results$/);
  });
});

test("on a computer the search is a small list: Back leaves the page as before", async ({ page }) => {
  await start(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});
