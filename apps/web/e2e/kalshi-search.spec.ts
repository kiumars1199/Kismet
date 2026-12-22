// Dec 22: the header's search suggested only Polymarket bets while Today lists Kalshi, and a pasted Kalshi link found nothing.
import { expect, test } from "@playwright/test";

test("header search at 390: a team suggests its Kalshi bet first; a pasted Kalshi link opens the bet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/watchlist");
  const box = page.getByRole("combobox").first();
  const open = async () => { await expect(async () => { await box.click({ timeout: 2_000, force: true }); await expect(page.getByRole("listbox")).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 30_000 }); };
  await open();
  await box.fill("Texans");
  const first = page.getByRole("option").filter({ hasText: "Kalshi" }).first();
  await expect(first).toContainText("Houston to win");
  await expect(first).toContainText("Pays");
  await expect(page.getByRole("listbox")).not.toContainText(/[+−]\d+%/);   // no unlabelled return beside a name
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await first.click();
  await expect(page).toHaveURL(/\/m\/kalshi(%3A|:)KXNFLGAME-26DEC00-X\?side=/);

  await page.goto("/watchlist");
  await open();
  await box.fill("https://kalshi.com/markets/kxnflgame/professional-football-game/kxnflgame-26dec00-x");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/m\/kalshi(%3A|:)KXNFLGAME-26DEC00-X\?side=0/, { timeout: 20_000 });
});
