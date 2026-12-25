// Dec 25: with a window open ("Add a bet"), Back (the edge swipe on an iPhone) left the whole page. It closes the window now, and a window closed
// with its X leaves nothing behind: the next Back goes to the page before, as it always did.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });
const add = (page: Page) => page.getByRole("button", { name: /add a bet/i }).first();
const win = (page: Page) => page.getByRole("dialog", { name: "Add a bet" });
const start = async (page: Page) => {
  await page.goto("/results");
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  await add(page).tap();
  await expect(win(page)).toBeVisible();
};

test("Back closes the window and stays on the page; the next Back leaves", async ({ page }) => {
  await start(page);
  await page.goBack();
  await expect(win(page)).toBeHidden();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(add(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("closed with its X, opened and closed again: one Back leaves the page", async ({ page }) => {
  await start(page);
  for (let i = 0; i < 2; i++) {
    await win(page).getByRole("button", { name: "Close" }).tap();
    await expect(win(page)).toBeHidden();
    if (i === 0) { await add(page).tap(); await expect(win(page)).toBeVisible(); }
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("a tab tapped after the window was closed: Back, Back ends on the page before", async ({ page }) => {
  await start(page);
  await win(page).getByRole("button", { name: "Close" }).tap();
  await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Parlay" }).tap();
  await expect(page).toHaveURL(/\/combos$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(win(page)).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("Share on a bet: Back closes the share window, not the bet", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.locator("[data-row] a").first().tap();
  const share = page.getByTestId("share-bet").first();
  await share.tap();
  const sheet = page.getByRole("dialog", { name: /share/i });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/[?&]m=/);
  await expect(share).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/[?&]m=/);
});
