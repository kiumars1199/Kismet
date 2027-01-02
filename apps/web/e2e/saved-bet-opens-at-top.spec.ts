// Jan 2: a Kalshi bet has a page of its own. Tapped far down My list, it opened at the bottom of that page, its title and price out of sight.
import { expect, test } from "@playwright/test";

test("a Kalshi bet tapped far down My list opens at the top of its page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/about");
  await page.evaluate(() => {
    localStorage.setItem("me:v1:watchlist", JSON.stringify(Array.from({ length: 12 }, (_, n) => ({ id: `w${n}`, user_id: "local", created_at: new Date(Date.now() - 1e6 + n).toISOString(), updated_at: new Date().toISOString(), market_id: n ? `kalshi:KXGONE-${n}` : "kalshi:KXNFLGAME-26DEC00-X",
      side_index: 0, note: null, target_price: null, snapshot: { question: `Saved ${n}`, outcome: "Yes", ask: 0.6, roi_pct: 1, closes_at: Date.now() / 1000 + 9e5, saved_side: 0 } }))));
  });
  await page.goto("/watchlist");
  const last = page.getByRole("main").locator('a[href*="/m/kalshi"]').last();
  await last.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(600);
  await last.click();
  await expect(page).toHaveURL(/KXNFLGAME-26DEC00-X/);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
