// Dec 30: My bets with a real record. On a computer the totals were cut ("$14,19"), a long name lost its "not to win", and a loss was drawn as a bar to the right.
import { expect, test } from "@playwright/test";

const bet = (i: number, o: object) => ({ id: `j${i}`, market_id: `gone-${i}`, side_index: 0, outcome: "Yes", question: `Bet ${i}`, category: "sports", niche: "nba", price: 0.5, shares: 20, fee: 0,
  placed_at: `2026-12-${10 + i}T10:00:00.000Z`, model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
  created_at: `2026-12-${10 + i}T10:00:00.000Z`, updated_at: `2026-12-${10 + i}T10:00:00.000Z`, ...o });
const LONG = "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win";
const rows = [
  bet(1, { market_id: "own-1", question: LONG }),
  bet(2, { price: 0.91, shares: 10_989, result: "lost", settled_at: "2026-12-20T10:00:00.000Z", pnl_usd: -9_999.99 }),
  bet(3, { result: "won", settled_at: "2026-12-21T10:00:00.000Z", pnl_usd: 10 }),
];
for (const width of [375, 1280]) test(`My bets shows a whole record at ${width} px: totals, names, one table and a loss to the left of $0`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((r) => localStorage.setItem("me:v1:journal", JSON.stringify(r)), rows);
  await page.goto("/bets");
  expect(await page.getByRole("heading", { name: LONG }).evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(2);
  await page.getByTestId("mybets-more").locator("summary").click();
  const totals = page.getByTestId("mybets-totals");
  await expect(totals).toContainText("−$9,990");
  expect(await totals.evaluate((e) => [...e.querySelectorAll("*")].filter((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0 && /^[$−+\d]/.test(x.textContent ?? "")).map((x) => x.textContent))).toEqual([]);
  await expect(page.getByTestId("pnl-sport")).toBeVisible();
  await expect(page.getByTestId("pnl-topic")).toHaveCount(0);   // the same table again
  const topic = page.locator("figure", { hasText: "Profit by topic" });
  await expect(topic.getByText("$0", { exact: true })).toBeVisible();
});
