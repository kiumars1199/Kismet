// Jan 1 2027: "Checking your results…" stood on a line of its own above the bets, for a second each time My bets was opened: every button under it
// went down 40 px and back up.
import { expect, test } from "@playwright/test";

test("My bets: nothing moves while the results are checked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let answer = () => {};
  const held = new Promise<void>((f) => { answer = f; });
  await page.route("**/api/settle", async (r) => { await held; await r.fulfill({ json: {} }); });
  await page.goto("/about");
  await page.evaluate(() => {
    const at = new Date().toISOString();
    localStorage.setItem("me:v1:journal", JSON.stringify([{ id: "a", user_id: "local", created_at: at, updated_at: at, market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, outcome: "Yes", question: "Bills vs Chiefs", category: null, niche: null,
      price: 0.4, shares: 25, fee: 0, placed_at: at, model_win_prob: 0.45, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null }]));
  });
  await page.goto("/bets");
  const tops = async () => ({ add: (await page.getByTestId("add-bet").boundingBox())!.y, bet: (await page.getByTestId("my-bet").first().boundingBox())!.y });
  await expect(page.getByTestId("add-bet")).toBeVisible();
  await expect(page.getByText("Checking your results…")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const during = await tops();
  answer();
  await expect(page.getByText("Checking your results…")).toBeHidden();
  expect(await tops()).toEqual(during);
});
