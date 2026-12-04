// M3: a bet matched on Kalshi shows both venues. On the zero-picks fixtures (e2e-zero/make-fixtures.mjs) every third sports market carries side.xvenue
// (Kalshi cheaper on every other one). At 390 and 1440 px: a home row says "Pays more on <venue>: Nx vs Nx", its payout is the better of the two, and the
// detail page lists the payout on each venue after its fee with the same line. No "edge", "value" or "best bet" wording anywhere on those pages.
import { expect, test, type Page } from "@playwright/test";

const LINE = /^Pays more on (Kalshi|Polymarket|Polymarket US): (\d+(?:\.\d+)?)x vs (\d+(?:\.\d+)?)x$/;
const BANNED = /\bbest bets?\b|\btop picks?\b|\bedges?\b|\bvalues?\b|\bworth it\b/i;
const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";

async function firstMatchedRow(page: Page, wantVenue: "Kalshi" | "Polymarket") {
  for (const key of ["safer", "mid", "big"]) {
    await page.getByTestId(`range-${key}`).click();
    await expect(page.getByTestId(`range-${key}`)).toHaveAttribute("aria-selected", "true");
    await page.locator("article[data-testid=bet-card]").first().waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
    const rows = page.locator("article[data-testid=bet-card]").filter({ has: page.getByTestId("venue-line") });
    for (let i = 0; i < await rows.count(); i++) {
      const row = rows.nth(i);
      const line = (await row.getByTestId("venue-line").innerText()).trim();
      const m = LINE.exec(line);
      if (m && m[1]!.startsWith(wantVenue)) return { row, line, m, id: (await row.getAttribute("data-market-id"))! };
    }
  }
  return null;
}

for (const width of [390, 1440]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const want of ["Kalshi", "Polymarket"] as const) {
      test(`a matched home row names the venue that pays more (${want}), its payout is that figure, and the detail lists both venues`, async ({ page }) => {
        await page.goto("/");
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
        const hit = await firstMatchedRow(page, want);
        expect(hit, `a row where ${want} pays more`).not.toBeNull();
        const { row, line, m, id } = hit!;
        const better = Number(m[2]), worse = Number(m[3]);
        expect(better).toBeGreaterThan(worse);
        // the row's payout is the better figure (rows print 2 decimals under 10x, 1 decimal from 10x)
        const pays = (await row.locator("[data-slot=pays]").innerText()).trim();
        expect(pays).toBe(`${m[2]}x`);
        expect(await row.innerText()).not.toMatch(/¢|\$/);

        const href = await row.locator("h3 a").getAttribute("href");
        await page.goto(href ?? `/m/${id}`);
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
        const block = page.getByTestId("best-price");
        await expect(block).toBeVisible();
        await expect(block.getByTestId("best-price-line")).toHaveText(line);
        await expect(block.locator("[data-venue=kalshi]")).toBeVisible();
        await expect(block.locator("[data-venue=polymarket], [data-venue=us]").first()).toBeVisible();
        await expect(page.getByTestId("hero-pays")).toHaveText(`${m[2]}x`);
        await block.getByTestId("best-price-basis").locator("summary").click();
        await expect(block.getByTestId("best-price-basis")).toContainText("standard fee");
        await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
        expect(await page.evaluate(() => document.body.innerText)).not.toMatch(BANNED);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      });
    }
  });
}
