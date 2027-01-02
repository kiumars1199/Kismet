// Jan 2: a Kalshi bet link for a bet that is not open (a finished game, a character lost in a chat) showed "Sign up free to see this
// bet: its chance, its price and what it pays", and after the whole sign-up the visitor met "This page doesn't exist" (or, for a
// finished game, only how it ended).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a dead Kalshi bet link: sign-up says the bet isn't open, and promises no bet", async ({ page }) => {
  await page.goto("/m/kalshi:KXNOPE-26DEC01-X");
  await expect(page).toHaveURL(/\/signup\?next=/);
  await expect(page.getByTestId("signup-wall")).toHaveText("That bet isn't open any more, or its link is incomplete. Sign up free to see today's bets.");
  await expect(page.getByRole("main")).not.toContainText("to see this bet");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("a live Kalshi bet link still names its bet", async ({ page }) => {
  await page.goto("/check");
  await page.getByPlaceholder("Team, topic or a link").fill("chiefs");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.locator("[data-check-hit]").filter({ hasText: "Kalshi" }).first().click();
  await expect(page).toHaveURL(/\/signup\?next=/);
  await expect(page.getByRole("main")).toContainText("Sign up free to see: ");
  await expect(page.getByRole("main")).not.toContainText("isn't open any more");
});
