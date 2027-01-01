// Dec 31: a file from another site said "Imported 0 bets, skipped 1 row missing market, side, price or shares." and not what file to pick.
import { expect, test } from "@playwright/test";

test("importing a file that isn't ours says which file to use", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  const pick = page.locator('input[type="file"]');
  const file = (text: string) => ({ name: "bets.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await pick.setInputFiles(file("Date,Market,Side,Price,Count\n12/30/2026,Cincinnati,Yes,0.61,10\n"));
  await expect(page.getByText("No bets found in that file. It needs to be a file you saved with Export CSV.")).toBeVisible();
  await pick.setInputFiles(file("market_id,side_index,question,price,shares\nimp-a,0,Bet A,0.5,20\nimp-b,,,,\n"));
  await expect(page.getByText("Imported 1 bet, skipped 1 row missing market, side, price or shares.")).toBeVisible();
});
