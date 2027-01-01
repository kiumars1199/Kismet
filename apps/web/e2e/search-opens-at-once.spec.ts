// On a slow connection a bet picked in the search box closed the list and then showed nothing until the bet's page was there (Dec 28); so
// did "Check your state" and an alert in the bell. The next page's shape is now up right after the tap.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

const slow = (page: Page) => page.route(/[?&]_rsc=/, async (route) => {
  if (!route.request().headers()["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 3_000));
  await route.continue().catch(() => {});
});
const lands = async (page: Page, url: RegExp) => {
  await expect(page.getByTestId("opening")).toBeVisible({ timeout: 1_000 });
  await expect(page).toHaveURL(url, { timeout: 15_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
};
const box = (page: Page) => page.getByRole("combobox", { name: "Search markets" });

test("a Kalshi bet picked in the search box: its page's shape at once, then the bet", async ({ page }) => {
  await slow(page);
  await page.goto("/settings");
  await box(page).fill("spurs");
  await page.getByRole("option").filter({ hasText: /San Antonio/ }).first().click();
  await lands(page, /\/m\/kalshi/);
});

test("words searched from another page: the list's shape at once", async ({ page }) => {
  await slow(page);
  await page.goto("/settings");
  await box(page).fill("texans");
  await box(page).press("Enter");
  await lands(page, /\/markets\?q=texans/);
});

test("an alert in the bell: the list closes and its bet's shape is up", async ({ page }) => {
  await page.addInitScript((id) => {
    localStorage.setItem("me:v1:alert_events", JSON.stringify([
      { id: "e1", user_id: "local", rule_id: "r1", market_id: id, payload: { title: "Spurs to win", message: "Now 60%" }, channel: "inapp", fired_at: new Date().toISOString(), read_at: null },
    ]));
  }, "kalshi:KXNBAGAME-26NOV19LACSAS-SAS");
  await slow(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: /^Alerts, 1/ }).click();
  await page.getByTestId("inbox").getByRole("button").click({ noWaitAfter: true });
  await expect(page.getByRole("dialog", { name: "Alerts inbox" })).toHaveCount(0);
  await lands(page, /\/m\/kalshi/);
});

test("the state link on a bet", async ({ page }) => {
  await slow(page);
  await page.goto("/m/6417673");
  // Dec 30, once in CI: tapped before React had the link, it opened as a plain link (fine for a person, no shape to look for)
  await expect.poll(() => page.getByTestId("state-link").first().evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps$"))), { timeout: 15_000 }).toBe(true);
  await page.getByTestId("state-link").first().click({ noWaitAfter: true });
  await lands(page, /\/state\?next=/);
});
