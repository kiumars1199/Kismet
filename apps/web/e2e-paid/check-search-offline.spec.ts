// Check a bet (Dec 24): with the connection down, a word search blamed the site ("Search is unavailable right now"). It now says what a
// pasted link says, and searching again once the connection is back works.
import { expect, test } from "./fixtures";

test("signed out at 440 px: a search with no connection says to check it, and works again when the connection is back", async ({ page, context }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check");
  const box = page.getByLabel("Bet link or words");
  await expect(box).toBeVisible();
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await box.fill("colts");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Couldn't reach Kismet. Check your connection and try again.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Search is unavailable/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  await context.setOffline(false);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Couldn't reach Kismet. Check your connection and try again.")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: /Colts/ }).first()).toBeVisible({ timeout: 15_000 });
});
