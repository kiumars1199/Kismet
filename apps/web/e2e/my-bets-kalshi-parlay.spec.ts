// Dec 25: a parlay kept at Kalshi's price never got its result (Polymarket was asked about it), and its title in My bets opened a page that can't exist.
import { expect, test } from "@playwright/test";

test("a Kalshi parlay in My bets: no dead link, its result is asked for and shown; one that was never one market is not asked about", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const asked: string[][] = [];
  await page.route("**/api/settle", async (r) => {
    asked.push((r.request().postDataJSON() as { ids: string[] }).ids);
    await r.fulfill({ json: { "kalshi-KXMVE-S1-AB": { resolved: true, winner_side_index: 0, closing_prices: [null, null] } } });
  });
  await page.goto("/about");
  await page.evaluate(() => {
    const at = new Date().toISOString();
    const bet = (id: string, market_id: string, question: string) => ({ id, user_id: "local", created_at: at, updated_at: at, market_id, side_index: 0, outcome: "Yes", question, category: null, niche: null, price: 0.4, shares: 25, fee: 0,
      placed_at: at, model_win_prob: 0.45, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null });
    localStorage.setItem("me:v1:journal", JSON.stringify([bet("a", "kalshi-KXMVE-S1-AB", "Parlay · 2 bets: Lakers win + Heat win"), bet("b", "combo-1-2", "Parlay · 2 bets: Rain + Snow")]));
  });
  await page.goto("/bets");
  const won = page.getByTestId("my-bet").filter({ hasText: "Lakers win" });
  await expect(won.getByTestId("bet-status")).toHaveText("Won");
  await expect(won).toContainText("45% chance");
  await expect(page.getByTestId("my-bet").filter({ hasText: "Rain" })).toHaveAttribute("data-state", "open");
  await expect(page.locator('a[href^="/m/kalshi-"], a[href^="/m/combo-"]')).toHaveCount(0);
  expect(asked).toEqual([["kalshi-KXMVE-S1-AB"]]);
  await page.getByRole("button", { name: /^It won: .*Rain/ }).click();   // no site grades it, so its card asks, as for a bet typed in by hand
  await expect(page.getByTestId("my-bet").filter({ hasText: "Rain" }).getByTestId("bet-status")).toHaveText("Won");
});
