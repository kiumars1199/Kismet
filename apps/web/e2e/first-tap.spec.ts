// The page is drawn a moment before its code starts, longest on a slow phone: a tap on a payout tab or a sport in that moment was lost (Dec 25).
// Here the code never comes at all, so what answers is the page itself.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
});

test("Today: a payout tab and a sport tapped before the code starts open their list", async ({ page }) => {
  await page.goto("/", { waitUntil: "commit" });
  await page.getByTestId("range-3-5").or(page.getByRole("tab").nth(1)).first().click();
  await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("group", { name: "Sport" }).getByRole("button", { pressed: false }).first().click();
  await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");   // the payout chosen before stays
  await expect(page.getByRole("group", { name: "Sport" }).getByRole("button", { pressed: true })).toHaveCount(1);
  await expect(page.getByRole("group", { name: "Sport" }).getByRole("button", { name: "All sports" })).toHaveAttribute("aria-pressed", "false");
});

test("All bets: long shots shown by a tap before the code starts", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/markets", { waitUntil: "commit" });
  await page.getByRole("button", { name: /Hiding long shots/ }).click();
  await expect(page).toHaveURL(/wp=0(&|$)/);
});
