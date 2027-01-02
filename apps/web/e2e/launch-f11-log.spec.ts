// F11: one tap on a card adds a row to /journal; a settled fixture bet shows P&L, and the splits add up to the total.
import { expect, test, type Page } from "@playwright/test";
import { openFirst, row } from "./ice";

// The fixture markets are real Polymarket ids from a scan a week old, and several have since resolved there (7077574 closed
// 2026-11-18 as a win). /api/settle would then settle a just-logged bet at once. Settlement has its own unit tests, so
// these flows pin every market as still open instead of calling the live Gamma API.
const OPEN_MARKETS = (page: Page) => page.route("**/api/settle", (r) => r.fulfill({ json: {} }));

test("one tap from a Best bets card adds a row to /journal", async ({ page }) => {
  await OPEN_MARKETS(page);
  await page.goto("/");
  // v2: "I placed this" is in the bet detail. A bet with a button: intl-only bets have no log button (US off by default, owner Dec 1)
  const card = await openFirst(page, "us");
  await card.getByTestId("log-bet").click();
  await expect(card.getByTestId("log-bet-done")).toContainText("Logged");

  await card.getByRole("link", { name: "See My bets" }).click();
  await expect(page).toHaveURL(/\/bets$/);
  const rows = () => page.getByTestId("my-bet");
  await expect(rows().first()).toBeVisible();
  await expect(rows().first().getByTestId("bet-status")).toHaveText("Open");

  await page.reload();   // kept after a reload
  await expect(rows().first()).toBeVisible();

  // Dec 25: back on the bet, it says so; the button used to be there again, and a second tap logged it twice
  await rows().first().getByRole("link").click();
  await expect(page.getByTestId("log-bet-held").first()).toContainText("In My bets · $");
  await expect(page.getByTestId("log-bet")).toHaveCount(0);
  await page.getByTestId("log-bet-held").first().screenshot({ path: test.info().outputPath("held.png") });
  await page.getByTestId("log-bet-again").first().click();
  await expect(page.getByTestId("log-bet-done").first()).toContainText("Logged");
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(page.getByTestId("log-bet-held").first()).toBeVisible();   // the first one is still there
});

test("settled fixture bets: sport and topic totals equal the profit tile", async ({ page }) => {
  const row = (id: string, o: Record<string, unknown>) => ({
    id, market_id: `fx${id}`, side_index: 0, outcome: "Yes", question: `Fixture ${id}?`, category: "sports", niche: "nfl",
    price: 0.6, shares: 10, fee: 0, placed_at: "2026-11-16T03:30:00.000Z", model_win_prob: 0.7, model_edge: 0.1,
    closing_price: 0.65, result: "won", settled_at: "2026-11-17T00:00:00.000Z", pnl_usd: 4, tags: [], note: null, ...o,
  });
  await page.addInitScript((rows) => {
    if (!localStorage.getItem("me:v1:journal")) localStorage.setItem("me:v1:journal", JSON.stringify(rows));
  }, [row("1", {}), row("2", { result: "lost", pnl_usd: -6, niche: "nba", closing_price: 0.55 }), row("3", { category: "politics", niche: "elections", pnl_usd: 2.5 })]);
  await page.route("**/api/settle", (r) => r.fulfill({ json: {} }));
  await page.goto("/bets");   // My bets
  await expect(page.getByTestId("settled-summary")).toHaveText("2 won · 1 lost · +$0.50");
  await page.getByTestId("mybets-more").getByText("More", { exact: true }).click();   // UI v2: the totals sit in the closed More
  await expect(page.getByTestId("pnl-sport-total")).toHaveText("+$0.50");
  await expect(page.getByTestId("pnl-topic-total")).toHaveText("+$0.50");
  await expect(page.getByText("2 of 3 bets")).toBeVisible();   // beat the closing price
  // by sport, not category: NFL and NBA are separate rows, politics keeps its category name; one label source
  const sport = page.getByTestId("pnl-sport");
  await expect(sport.getByRole("cell", { name: "NFL", exact: true })).toBeVisible();
  await expect(sport.getByRole("cell", { name: "NBA", exact: true })).toBeVisible();
  await expect(sport.getByRole("cell", { name: "Sports", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("pnl-topic").getByRole("cell", { name: "NFL", exact: true })).toBeVisible();
});

test("one tap on the /check result logs the bet", async ({ page }) => {
  await OPEN_MARKETS(page);
  await page.goto("/");
  const d = await openFirst(page, "us");
  const href = await d.getByTestId("check-this-bet").getAttribute("href");   // v2: the Check link is in the bet detail
  await page.goto(href!);
  await page.getByTestId("log-bet").click();
  await expect(page.getByTestId("log-bet-done")).toContainText("Logged");
  await page.goto("/bets");   // My bets
  await expect(page.getByTestId("my-bet").first().getByTestId("bet-status")).toHaveText("Open");
});

test("bets list at 390: loading the plan moves nothing (CLS under 0.02)", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route("**/api/trade/config", (r) => r.fulfill({ json: { enabled: false, env: null, extensionId: "", riskUrl: "" } }));
  await page.goto("/");
  await row(page).first().waitFor();
  await openFirst(page, "us");
  await page.getByTestId("log-bet").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1_500);
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  console.log(`CLS /bets at 390 (paid): ${cls.toFixed(4)}`);
  expect(cls).toBeLessThan(0.02);
  await ctx.close();
});

// Dec 23: the form in the bet's numbers is in dollars, and a double tap logs the bet once (a failed save: e2e-paid/kalshi-log-bet).
test("the \"Log this bet\" form: dollars, and a double tap logs once", async ({ page }) => {
  await OPEN_MARKETS(page);
  await page.goto("/");
  const d = await openFirst(page, "us");
  const form = d.locator("section[aria-labelledby='log-h']");
  await form.evaluate((el) => { for (let p = el.parentElement; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true; });
  await form.getByLabel("Amount in dollars").fill("25");
  await expect(form).toContainText(/\$25 with the fee included\. Pays \$[\d,.]+ if it wins\./);
  await expect(form).not.toContainText(/shares/i);
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem("me:v1:journal") ?? "[]").length);
  const log = form.getByRole("button", { name: "Log this bet" });
  await log.evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(form.getByRole("status")).toContainText("Logged $25 on");
  expect(await count()).toBe(1);
});
