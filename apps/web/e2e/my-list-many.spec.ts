// Dec 25: each saved bet was a request of its own and the server answers 60 a minute: with 90 saved, 30 of them said "Couldn't load".
import { expect, test } from "@playwright/test";

test("90 saved bets: three requests, and every one has its price", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  type Bet = { id: string; question: string };
  const pages = await Promise.all([1, 2, 3].map(async (n) => ((await (await page.request.get(`/api/markets?pg=${n}`)).json()) as { rows: { market: Bet }[] }).rows));
  const bets = [...new Map(pages.flat().map((r) => [r.market.id, r.market])).values()].slice(0, 90);
  expect(bets).toHaveLength(90);
  await page.goto("/about");
  await page.evaluate((list) => {
    const at = new Date().toISOString();
    localStorage.setItem("me:v1:watchlist", JSON.stringify(list.map((m) => ({ id: `w-${m.id}`, user_id: "local", created_at: at, updated_at: at, market_id: m.id, side_index: 0, note: null, target_price: null,
      snapshot: { question: m.question, outcome: "Yes", ask: 0.6, roi_pct: 1, closes_at: Date.now() / 1000 + 9e5, saved_side: 0 } }))));
  }, bets);
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/api\/markets\//.test(r.url())) asked.push(r.url()); });
  const answers = Promise.all([0, 1, 2].map((n) => page.waitForResponse((r) => { const m = /some\?ids=(.+)$/.exec(r.url()); return !!m && r.ok() && m[1]!.split(",").includes(bets.map((b) => b.id).sort()[n * 40]!); })));
  await page.goto("/watchlist");
  await answers;
  await expect(page.getByText(/90 saved/)).toBeVisible();
  await expect(page.getByText(/Couldn.t load/)).toHaveCount(0);
  await expect(page.getByText(/no longer listed/i)).toHaveCount(0);
  expect(asked).toHaveLength(3);
  expect(asked.every((u) => u.includes("/api/markets/some?ids="))).toBe(true);
});
