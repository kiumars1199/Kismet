// S6 (first half): /results tiles equal fixture backtest.json. Plus landing, pricing and status smoke checks.
// The /tools Kelly half of S6 belongs to Lane D2.
import { expect, test } from "@playwright/test";
import fixture from "../test/fixtures/backtest.json";

const r = fixture.results[String(fixture.chosen_half_life_days ?? "None") as keyof typeof fixture.results].taker;

// T-hon1: the fixture backtest.json is the old rule (no `tradable.of`), so nothing validates: no backtest return shows,
// and the page says why. The tiles-equal-the-file check for a run marked `tradable.of` is in
// test/hon1-no-backtest-returns.test.tsx (the e2e server reads this one fixture).
test("S6: old-rule backtest: no tiles, the honest caveat instead", async ({ page }) => {
  expect(r.flags).toBeGreaterThan(0);   // the file does hold a result; the page must not print it
  expect((fixture as { tradable?: { of?: number } }).tradable?.of).toBeFalsy();
  await page.goto("/results/all");   // UI v2: the full record, behind "See every graded pick"
  for (const k of ["bets", "ret", "cents", "t", "events"]) await expect(page.getByTestId(`tile-${k}`)).toHaveCount(0);
  await expect(page.getByText("Average return")).toHaveCount(0);
  await expect(page.getByTestId("backtest-caveat")).toBeVisible();
  await expect(page.getByText("ran under our old rule", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Limitations" })).toBeVisible();
  await expect(page.getByText("Market analytics, not financial advice.")).toBeVisible();
});

test("landing (/about): headline, counters, preview cards, Open screener", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("See the most likely winners at every payout.");
  await expect(page.getByText("live bets settled")).toBeVisible();   // T-hon1: the live record, not the backtest's count
  // Marc #28 (Nov 20): the top 3 are the real Best bets card, sorted by the return each card shows (a band's low end on
  // Free), with the same payout line and the same $10 stake inside "Why this bet?"
  const cards = page.locator("article[data-testid=bet-card]");
  await expect(cards.first()).toBeVisible();
  if (await cards.first().getAttribute("data-kalshi")) {
    // K1: with the Kalshi switch on (these configs) the counters and the cards are Kalshi's: the landing's Free sample, payout 1 / ask, basis one tap away
    await expect(page.getByText("Kalshi markets checked")).toBeVisible();
    await expect(page.getByText("open Kalshi bets listed")).toBeVisible();
    await expect(cards).not.toHaveCount(0);
    for (const t of await cards.locator("[data-slot=pays]").allTextContents()) expect(t).toMatch(/^[\d.]+x$/);
    await cards.first().getByText("Where this comes from").click();
    await expect(cards.first().getByTestId("kalshi-payout-basis")).toBeVisible();
    await expect(cards.first().getByTestId("venue-button")).toHaveText(/Bet on Kalshi/);
  } else {
    const rets = (await cards.getByTestId("card-return").allTextContents()).map((t) => Number(/[+−-]?[\d.]+/.exec(t)![0].replace("−", "-")));
    expect(rets.length).toBeGreaterThan(0);
    expect([...rets].sort((x, y) => y - x)).toEqual(rets);
    for (const t of await cards.getByTestId("card-money").allTextContents()) expect(t).toMatch(/^Pays [\d.]+x/);
    await cards.first().getByText("Why this bet?").click();
    await expect(cards.first().getByTestId("why-back").locator("p")).toHaveText(/^If it wins you get \$[\d,.]+ back \(\$10 \+ \$[\d,.]+\)$/);
  }
  await expect(page.getByTestId("freshness")).toBeVisible();
  await page.getByRole("link", { name: "Open screener", exact: true }).click();
  await expect(page).toHaveURL(/\/markets/);
});

test("pricing: yearly toggle shows the yearly price", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("radio", { name: /Yearly/ })).toHaveAttribute("aria-checked", "true");   // UI v2: yearly is pre-selected
  await page.getByRole("radio", { name: "Monthly" }).click();
  await expect(page.getByTestId("price-pro")).toHaveText("$11.99");
  await expect(page.getByRole("columnheader", { name: "Pro · $11.99" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Premium · $19.99" })).toBeVisible();
  await page.getByRole("radio", { name: /Yearly/ }).click();
  await expect(page.getByText("$119.99 billed yearly")).toBeVisible();
  await expect(page.getByTestId("save-pro")).toContainText("save 16%");   // T-291 #15: per plan, from the prices
  await expect(page.getByTestId("save-premium")).toContainText("save 16%");
  await expect(page.getByTestId("price-premium")).toHaveText("$16.67");   // $199.99 / 12
  await expect(page.getByText("Demo: every feature is unlocked", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start trial" }).first()).toHaveAttribute("href", "/");
});

test("status page lists scan, fit and backtest times", async ({ page }) => {
  await page.goto("/status");
  for (const name of ["Last market scan", "Last model fit", "Last backtest"]) await expect(page.getByText(name)).toBeVisible();
  // T-291 #16: the data source names the product engine, never the config instance ("engine instance demo")
  await expect(page.getByText("Kismet engine", { exact: false })).toBeVisible();
  await expect(page.getByText(/engine instance|instance demo/)).toHaveCount(0);
});
