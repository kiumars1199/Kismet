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

test("/about: the plain How it works explainer (Dec 7): no counters, sample bets or plans; sign-up, plans and results linked", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How it works");
  await expect(page.getByText("live bets settled")).toHaveCount(0);   // no counters: the live record is on /results
  await expect(page.locator("article[data-testid=bet-card]")).toHaveCount(0);   // the sample bets are on the front page
  await expect(page.getByRole("link", { name: "Open screener" })).toHaveCount(0);
  await expect(page.getByTestId("about-cta")).toHaveAttribute("href", "/signup");
  // signed in (as the demo is): straight to the bets, no sign-up button
  await expect(page.getByTestId("about-today")).toBeVisible();
  await expect(page.getByTestId("about-cta")).toBeHidden();
  await page.getByRole("main").getByRole("link", { name: "See plans" }).click();
  await expect(page).toHaveURL(/\/pricing/);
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

test("/results: Today's Kalshi games have their own record, with the latest games a tap away (Dec 24)", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/results");
  const rec = page.getByTestId("kalshi-record");
  await expect(rec.getByRole("heading", { level: 2 })).toHaveText("Today's Kalshi games");
  await expect(rec.getByTestId("kr-won")).toHaveText(/^\d+%$/);
  await expect(page.getByTestId("results-scope")).toHaveCount(0);
  await rec.getByText("See the latest games").click();
  await expect(rec.getByTestId("kr-game").first()).toContainText(/ to beat .+% chance(Won|Lost)$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
