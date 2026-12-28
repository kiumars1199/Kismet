// "kalshi.com" typed on its own in Check a bet (Dec 27): it listed four unrelated bets, while typing and on Check. It is a link to no
// bet, and is told so.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const [typed, site] of [["kalshi.com", "Kalshi"], ["polymarket.com", "Polymarket"]] as const) {
  test(`${typed}: no rows while typing, and Check says it isn't a bet's link`, async ({ page }) => {
    await page.goto("/check");
    await page.waitForLoadState("networkidle");
    const box = page.getByLabel("Bet link or words");
    await box.click();
    await page.keyboard.type(typed, { delay: 120 });   // a letter at a time: "kalshi" on the way may find rows
    await page.waitForTimeout(1_200);
    await expect(page.getByTestId("check-hits").locator("li")).toHaveCount(0);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: "link" })).toContainText(`That ${site} link doesn't go to a bet. Open the bet on ${site} and copy its link.`);
    await expect(page.getByTestId("check-hits").locator("li")).toHaveCount(0);
    // the site's name as a word still searches
    await box.fill(typed.split(".")[0]!);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByTestId("check-hits").locator("li").first().or(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ }).first()).first()).toBeVisible({ timeout: 30_000 });
  });
}
