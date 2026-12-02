// UI v2 My bets and Results (docs/design/ui-v2/MyBets, Results). My bets opens plain: the record card and the Open / Settled lists;
// charts and P&L totals (neutral colours) are one tap away in Details, and "Estimated return at entry" is gone. Results is one screen of the live record, and the
// full record is behind "See every graded pick".
import { expect, test } from "@playwright/test";

const row = (id: string, o: Record<string, unknown>) => ({
  id, market_id: `fx${id}`, side_index: 0, outcome: "Yes", question: `Fixture ${id}?`, category: "sports", niche: "nfl",
  price: 0.6, shares: 10, fee: 0, placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: 0.7, model_edge: 0.1,
  closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null, ...o,
});

test("My bets default view: record card and lists; no charts, P&L totals or entry return until Details opens", async ({ page }) => {
  await page.addInitScript((rows) => { if (!localStorage.getItem("me:v1:journal")) localStorage.setItem("me:v1:journal", JSON.stringify(rows)); },
    [row("1", {}), row("2", { result: "won", pnl_usd: 4, settled_at: "2026-11-17T00:00:00.000Z" }), row("3", { result: "lost", pnl_usd: -6, settled_at: "2026-11-17T00:00:00.000Z" })]);
  await page.route("**/api/settle", (r) => r.fulfill({ json: {} }));
  await page.goto("/journal");
  await expect(page.getByTestId("my-record")).toContainText("1–1");
  await expect(page.getByRole("tab", { name: "Open 1" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Estimated return at entry")).toBeHidden();
  await expect(page.getByTestId("pnl-sport")).toBeHidden();
  await expect(page.getByText("Profit over time")).toBeHidden();
  await page.getByText("Details: profit, charts and totals").click();
  await expect(page.getByText("Estimated return at entry")).toHaveCount(0);
  await expect(page.getByTestId("pnl-sport")).toBeVisible();
});

test("Results is one screen of the live record; every graded pick is one tap away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/track-record");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Do our picks win?");
  await expect(page.getByTestId("picks-won").or(page.getByTestId("picks-caveat"))).toBeVisible();
  await expect(page.getByTestId("bands")).toBeVisible();
  await expect(page.getByTestId("backtest-caveat")).toHaveCount(0);   // no test numbers or tiles on this screen
  await expect(page.getByRole("heading", { name: "Limitations" })).toHaveCount(0);
  await page.getByTestId("see-every-pick").click();
  await expect(page).toHaveURL(/\/track-record\/all$/);
  await expect(page.getByRole("heading", { name: "Limitations" })).toBeVisible();
});
