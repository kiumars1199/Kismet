// Jan 1: Filters, "My list only" on Today said how many bets there were without it ("268 bets" over the three saved), "0 bets" on the other payouts, and
// left out a saved bet that was further down than the first page.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const myListOnly = async (page: import("@playwright/test").Page) => {
  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByText("My list only", { exact: true }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/wl=1/);
};
const counts = async (page: import("@playwright/test").Page) =>
  (await page.getByRole("tablist", { name: "Payout range" }).getByRole("tab").allInnerTexts()).map((t) => t.match(/(\d+) bets?$/)?.[1]);

test("Today, My list only: each payout counts and lists the saved bets", async ({ page }) => {
  await page.goto("/?ven=kalshi");
  await page.waitForLoadState("networkidle");
  const cards = page.getByTestId("bet-card");
  await cards.first().locator("[data-watch]").click();
  await expect(cards.first().locator("[data-watch]")).toHaveAttribute("aria-pressed", "true");
  await myListOnly(page);
  await expect(cards).toHaveCount(1);
  await expect.poll(() => counts(page)).toEqual(["1", "0", "0"]);
  await expect(page.getByRole("button", { name: /Show more/ })).toHaveCount(0);
});

test("Today, My list only with nothing saved says so and still shows open bets", async ({ page }) => {
  await page.goto("/?ven=kalshi");
  await page.waitForLoadState("networkidle");
  await myListOnly(page);
  await expect(page.getByRole("heading", { name: "No open bets from My list" })).toBeVisible();
  await expect(page.getByTestId("kalshi-nearest")).toBeVisible();
});
