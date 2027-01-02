// Dec 24: "Return", "Win rate" and "Beat the closing price" on My bets said what they mean only under a mouse. On a phone a tap now does.
import { expect, test } from "@playwright/test";

const row = (id: string, o: Record<string, unknown>) => ({
  id, market_id: `fx${id}`, side_index: 0, outcome: "Yes", question: `Fixture ${id}?`, category: "sports", niche: "nfl",
  price: 0.6, shares: 10, fee: 0, placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: 0.7, model_edge: 0.1,
  closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null, ...o,
});
test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("each My bets number says what it means on a tap, inside the screen", async ({ page }) => {
  await page.addInitScript((rows) => { if (!localStorage.getItem("me:v1:journal")) localStorage.setItem("me:v1:journal", JSON.stringify(rows)); },
    [row("1", {}), row("2", { result: "won", pnl_usd: 4, settled_at: "2026-11-17T00:00:00.000Z" }), row("3", { result: "lost", pnl_usd: -6, settled_at: "2026-11-17T00:00:00.000Z" })]);
  await page.route("**/api/settle", (r) => r.fulfill({ json: {} }));
  await page.goto("/bets");
  await expect(page.getByTestId("my-bet")).toHaveCount(3);   // the demo's bets are read once the page is awake
  await page.getByTestId("mybets-more").getByText("More", { exact: true }).tap();
  for (const [name, says] of [
    ["What profit / loss means", "Open bets don't count yet"], ["What return means", "$10 made for every $100 bet"],
    ["What win rate means", "can still lose money"], ["What beating the closing price means", "just before the market closed"],
  ] as const) {
    const i = page.getByRole("button", { name, exact: true });
    await i.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);   // a page still scrolling closes it, as it should
    await i.tap();
    const tip = page.getByTestId("tip").filter({ visible: true });
    await expect(tip).toHaveCount(1);
    await expect(tip).toContainText(says);
    const b = (await tip.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(440);
    if (process.env.SHOT && name.includes("closing")) await page.screenshot({ path: process.env.SHOT });
    await i.tap();
    await expect(tip).toHaveCount(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
