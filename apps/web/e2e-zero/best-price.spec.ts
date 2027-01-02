// M3: a bet matched on Kalshi shows both venues. On the zero-picks fixtures (e2e-zero/make-fixtures.mjs) every third sports market carries side.xvenue
// (Kalshi cheaper on every other one; some quotes 12 minutes old). At 390 and 1440 px: a home row says "Pays more on <venue>: Nx vs Nx", its own payout stays the
// Polymarket figure, and the detail page lists the payout on each venue after its fee with the same line, an "Open on Kalshi" link only when Kalshi pays more. No "edge", "value" or "best bet" wording anywhere on those pages.
import { expect, test, type Page } from "@playwright/test";

const LINE = /^Pays more on (Kalshi|Polymarket|Polymarket US): (\d+(?:\.\d+)?)x vs (\d+(?:\.\d+)?)x(?: · Kalshi price (\d+) min old)?$/;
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
        // the row's payout stays Polymarket's: the lower figure when Kalshi pays more, the higher when Polymarket does
        const polyPays = want === "Kalshi" ? m[3] : m[2];
        const pays = (await row.locator("[data-slot=pays]").innerText()).trim();
        expect(pays).toBe(`${polyPays}x`);
        if (m[4]) expect(Number(m[4])).toBeGreaterThanOrEqual(5);
        expect(await row.innerText()).not.toMatch(/¢/);   // step 7: the card has the Kalshi card's "$10 → $Y" stake line, so dollars are allowed; cents never
        expect(await row.innerText()).toMatch(/\$10 → \$[\d,.]+/);

        const href = await row.locator("h3 a").getAttribute("href");
        await page.goto(href ?? `/m/${id}`);
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
        const block = page.getByTestId("best-price");
        await expect(block).toBeVisible();
        await expect(block.getByTestId("best-price-line")).toHaveText(new RegExp(`^${line.replace(/ · Kalshi price.*$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));   // the age, when there is one, ticks on
        await expect(block.locator("[data-venue=kalshi]")).toBeVisible();
        await expect(block.locator("[data-venue=polymarket], [data-venue=us]").first()).toBeVisible();
        await expect(page.getByTestId("hero-pays")).toHaveText(`${polyPays}x`);
        if (want === "Kalshi") {
          const open = block.getByTestId("open-kalshi");
          await expect(open).toHaveText("Open on Kalshi");
          await expect(open).toHaveAttribute("href", /^https:\/\/kalshi\.com\//);
          await expect(block.getByText("Bet only what you can afford to lose.")).toBeVisible();
        } else {
          await expect(block.getByTestId("open-kalshi")).toHaveCount(0);
        }
        await block.getByTestId("best-price-basis").locator("summary").click();
        await expect(block.getByTestId("best-price-basis")).toContainText("standard fee");
        await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
        expect(await page.evaluate(() => document.body.innerText)).not.toMatch(BANNED);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      });
    }
  });
}
