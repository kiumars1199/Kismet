// UI v2 My bets and Results (docs/design/ui-v2/MyBets, Results). My bets opens plain: the record card and the Open / Settled lists;
// charts and P&L totals (neutral colours) are one tap away in Details, and "Estimated return at entry" is gone. Results is one screen of the live record, and the
// full record is behind "See every graded pick".
import { expect, test } from "@playwright/test";

const row = (id: string, o: Record<string, unknown>) => ({
  id, market_id: `fx${id}`, side_index: 0, outcome: "Yes", question: `Fixture ${id}?`, category: "sports", niche: "nfl",
  price: 0.6, shares: 10, fee: 0, placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: 0.7, model_edge: 0.1,
  closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null, ...o,
});

test("My bets default view: open cards, settled summary; no charts or P&L totals until More opens", async ({ page }) => {
  await page.addInitScript((rows) => { if (!localStorage.getItem("me:v1:journal")) localStorage.setItem("me:v1:journal", JSON.stringify(rows)); },
    [row("1", {}), row("2", { result: "won", pnl_usd: 4, settled_at: "2026-11-17T00:00:00.000Z" }), row("3", { result: "lost", pnl_usd: -6, settled_at: "2026-11-17T00:00:00.000Z" })]);
  await page.route("**/api/settle", (r) => r.fulfill({ json: {} }));
  await page.goto("/bets");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My bets");
  await expect(page.getByText("Bets you logged, and how they did.")).toBeVisible();
  const open = page.getByTestId("mybets-open").getByTestId("my-bet");
  await expect(open).toHaveCount(1);
  await expect(open.getByTestId("bet-status")).toHaveText("Open");
  await expect(open).toContainText("70% chance · pays 1.67x");
  await expect(open).toContainText("$6 → $10.00");   // what it brings back in dollars and cents, as on the card
  await expect(page.getByTestId("settled-summary")).toHaveText("1 won · 1 lost · −$2.00");
  await expect(page.getByTestId("mybets-settled").getByTestId("my-bet")).toHaveCount(2);
  await expect(page.locator("table:visible")).toHaveCount(0);
  await expect(page.getByTestId("pnl-sport")).toBeHidden();
  await expect(page.getByText("Profit over time")).toBeHidden();
  await page.getByTestId("mybets-more").getByText("More", { exact: true }).click();
  await expect(page.getByTestId("pnl-sport")).toBeVisible();
  await expect(page.getByText("Profit over time")).toBeVisible({ timeout: 15_000 });   // the charts load when More opens
  await expect(page.locator("figure svg.recharts-surface").first()).toBeVisible();
});

test("My bets at 390: empty state, then no horizontal scroll with bets, 44px targets, one header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bets");
  await expect(page.getByText("No bets yet. Add one you placed, or tap “I placed this” on a bet in Today.")).toBeVisible();
  await page.getByTestId("mybets-to-today").click();
  await expect(page).toHaveURL(/\/$/);
  await page.addInitScript((rows) => { if (!localStorage.getItem("me:v1:journal")) localStorage.setItem("me:v1:journal", JSON.stringify(rows)); },
    [row("1", {}), row("2", { result: "won", pnl_usd: 4, settled_at: "2026-11-17T00:00:00.000Z" })]);
  await page.route("**/api/settle", (r) => r.fulfill({ json: {} }));
  await page.goto("/bets");
  await expect(page.getByTestId("my-bet")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator("header")).toHaveCount(1);
  await expect(page.locator("summary a")).toHaveCount(0);
  for (const b of await page.getByTestId("my-bet").getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
});

test("Results is one screen of the live record; every graded pick is one tap away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/results");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Do our picks win?");
  await expect(page.getByTestId("picks-won").or(page.getByTestId("picks-caveat"))).toBeVisible();
  await expect(page.getByTestId("bands")).toBeVisible();
  await expect(page.getByTestId("backtest-caveat")).toHaveCount(0);   // no test numbers or tiles on this screen
  await expect(page.getByRole("heading", { name: "Limitations" })).toHaveCount(0);
  await page.getByTestId("see-every-pick").click();
  await expect(page).toHaveURL(/\/results\/all$/);
  await expect(page.getByRole("heading", { name: "Limitations" })).toBeVisible();
});

test("My bets on a small iPhone: Mark result and Remove each stay on one line (Dec 30)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => localStorage.setItem("me:v1:journal", JSON.stringify([
    { id: "j1", market_id: "gone-1", side_index: 0, outcome: "Yes", question: "Rain in Oslo", category: "weather", niche: "weather", price: 0.5, shares: 20, fee: 0, placed_at: "2026-12-30T10:00:00.000Z",
      model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null, created_at: "2026-12-30T10:00:00.000Z", updated_at: "2026-12-30T10:00:00.000Z" },
  ])));
  await page.goto("/bets");
  for (const name of [/^Mark result/, /^Remove bet/]) {
    const lines = await page.getByTestId("my-bet").getByRole("button", { name }).evaluate((b) => { const r = document.createRange(); r.selectNodeContents(b); return r.getClientRects().length; });
    expect(lines).toBe(1);
  }
});
