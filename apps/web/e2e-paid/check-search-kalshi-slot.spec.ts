// Check a bet, signed out (Dec 24): four Polymarket rows filled the search list, so the Kalshi bet on the front page ("Colts at Texans")
// could not be found by its team names. One row is now kept for Kalshi's best match; Polymarket still leads signed out.
import { expect, test } from "./fixtures";

test("signed out at 440 px: \"texans\" finds the Kalshi bet too, and tapping it leads to sign-up for that bet", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check");
  const rows = page.getByTestId("check-hits").locator("li");
  await expect(async () => {
    await page.getByLabel("Bet link or words").fill("texans");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(rows.first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("Polymarket");            // what can be checked right here still comes first
  const kalshi = rows.filter({ hasText: "Colts at Texans: Houston to win" });
  await expect(kalshi).toHaveCount(1);
  await expect(kalshi).toContainText("Kalshi");
  await kalshi.getByRole("button").click();
  await page.waitForURL(/\/signup\?next=/, { timeout: 30_000 });
  expect(decodeURIComponent(decodeURIComponent(new URL(page.url()).searchParams.get("next")!))).toContain("/m/kalshi:KXNFLGAME");
  await expect(page.getByTestId("signup-bet")).toContainText("Sign up free to see: Colts at Texans: Houston to win");   // the sign-up page names the bet
});
