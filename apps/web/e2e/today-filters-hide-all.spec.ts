// Jan 1 2027: filters that hide every bet made Today say "Nothing is open to bet on at the moment" while hundreds of bets were open.
import { expect, test } from "@playwright/test";

test("Today: when the filters hide every bet it says so, and Clear filters brings the bets back", async ({ page }) => {
  await page.goto("/?ven=kalshi&p0=0.7&p1=0.6");   // a price from 70% to 60%: nothing can fit
  const empty = page.getByTestId("ice-empty");
  await expect(empty.getByRole("heading")).toHaveText("No bets fit your filters", { timeout: 30_000 });
  await expect(empty).not.toContainText("Nothing is open to bet on");
  await empty.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator("[data-row]").first()).toBeVisible({ timeout: 30_000 });
  await expect(page).not.toHaveURL(/p0=/);
});

test("Today: a sport whose bets the filters hide blames the filters, and Clear filters keeps the sport", async ({ page }) => {
  await page.goto("/?ven=kalshi&t=sports.nfl&p0=0.7&p1=0.6");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No NFL bets fit your filters", { timeout: 30_000 });
  const empty = page.getByTestId("empty-state");
  await expect(empty).not.toContainText("Nothing is open");
  await empty.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator("[data-row]").first()).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/t=sports\.nfl/);
  await expect(page).not.toHaveURL(/p0=/);
});
