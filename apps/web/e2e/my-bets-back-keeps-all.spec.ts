// Jan 2: "Show all" in My bets, a bet opened far down, Back: 20 bets again, and the place on the page gone.
import { expect, test } from "@playwright/test";

test("My bets: Back after Show all has every bet and the same place; a tab opens it short", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/about");
  await page.evaluate(() => {
    const at = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
    localStorage.setItem("me:v1:journal", JSON.stringify(Array.from({ length: 40 }, (_, n) => ({ id: `j${n}`, user_id: "local", created_at: at(n), updated_at: at(n), market_id: n === 38 ? "kalshi:KXNFLGAME-26DEC00-X" : `own-${n}`, side_index: 0,
      outcome: "Yes", question: `Bet ${n}`, category: null, niche: null, price: 0.5, shares: 20, fee: 0, placed_at: at(n), model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null }))));
  });
  await page.goto("/bets");
  const main = page.getByRole("main"), all = main.getByRole("button", { name: "Show all 40" });
  await all.click();
  const bet = main.locator('a[href*="KXNFLGAME-26DEC00-X"]').first();
  await bet.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const y = await page.evaluate(() => scrollY);
  await bet.click();
  await expect(page).toHaveURL(/\/m\/kalshi/);
  await page.goBack();
  await expect(bet).toBeInViewport();
  await expect(all).toHaveCount(0);
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(100);
  await page.getByRole("navigation").getByRole("link", { name: "Parlay" }).last().click();
  await expect(page).toHaveURL(/\/combos/);
  await page.getByRole("navigation").getByRole("link", { name: "My bets" }).last().click();
  await expect(all).toBeVisible();
});
