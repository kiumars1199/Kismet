// M4: combos while nothing validates (e2e-zero/make-fixtures.mjs). /combos and a combo's detail at 390 and 1440 px:
//   - real legs (2 or 3 titled bets, each its own game), each combo with the three numbers the product promises: the chance all legs win
//     (a whole percent), the payout (a multiplier) and, for Kalshi combos, what Kalshi's combo price adds (the fixtures have no Kalshi
//     tickers, so the line must be absent, never invented);
//   - the detail explains the chance and the payout in plain sentences, with where each chance comes from one tap away;
//   - what a visitor reads holds none of: best bet, top pick, edge, value, worth it, a star rating; no cents; the bet-button line is there.
import { expect, test, type Page } from "@playwright/test";

const BANNED: [string, RegExp][] = [
  ["best bet", /\bbest bets?\b/i], ["top pick", /\btop picks?\b/i], ["edge", /\bedges?\b/i],
  ["value", /\bvalues?\b/i], ["worth it", /\bworth it\b/i], ["star rating", /[★☆]|\bstar ratings?\b|\b\d\s*stars?\b|\bstars\b/i],
];
const CENTS = /\$\d+\.\d{2}\b|\d\s?¢/;
const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";
const TABS = [2, 3, 5, 10];

const sweep = (label: string, text: string) => {
  for (const [name, re] of BANNED) expect(text.match(re)?.[0] ?? null, `${label}: "${name}"`).toBeNull();
  expect(text.match(CENTS)?.[0] ?? null, `${label}: cents`).toBeNull();
};

/** Opens the first payout tab that has combos; returns its cards. */
async function firstTabWithCombos(page: Page) {
  for (const t of TABS) {
    await page.getByTestId(`combo-tab-${t}`).click();
    const cards = page.getByTestId("combo-card");
    if (await cards.count()) return cards;
  }
  throw new Error("no payout tab holds a combo");
}

for (const width of [390, 1440]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("combos list: real legs, the chance all win and the payout, plain words", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("/combos");
      await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
      const cards = await firstTabWithCombos(page);
      const n = await cards.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < Math.min(n, 6); i++) {
        const c = cards.nth(i);
        const legs = await c.getByTestId("combo-row-leg").allInnerTexts();
        expect(legs.length).toBeGreaterThanOrEqual(2);
        expect(legs.length).toBeLessThanOrEqual(3);
        expect(new Set(legs).size, "legs are different bets").toBe(legs.length);
        for (const l of legs) expect(l.trim().length).toBeGreaterThan(3);
        await expect(c.getByTestId("combo-row-chance")).toHaveText(/^(About \d{1,2}%|Under 1%|Over 99%)$/);
        await expect(c.getByTestId("combo-row-pays")).toHaveText(/^\d+(\.\d)?x$/);
        await expect(c.getByTestId("combo-plain")).toHaveText(new RegExp(`^(Both|All ${legs.length}) legs? win (about|under|over) (\\d{1,2}|1|99)% of the time\\. Pays \\d+(\\.\\d)?x\\.$`));
      }
      // most likely first
      const chances = (await cards.getByTestId("combo-row-chance").allInnerTexts()).map((t) => Number(t.replace(/\D/g, "")));
      expect(chances).toEqual([...chances].sort((a, b) => b - a));
      // no Kalshi line on a list row; the page reads plainly and has no horizontal scroll
      await expect(page.getByTestId("kalshi-extra")).toHaveCount(0);
      sweep("/combos", await page.evaluate(() => [document.title, document.body.innerText].join("\n")));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });

    test("combo detail: the three numbers in plain sentences, the basis one tap away", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("/combos");
      const cards = await firstTabWithCombos(page);
      const chance = (await cards.first().getByTestId("combo-row-chance").innerText()).trim();   // "About 18%", the same words as the detail
      const pays = (await cards.first().getByTestId("combo-row-pays").innerText()).trim();
      await cards.first().getByRole("button", { name: /^Open the/ }).click();
      const d = page.getByRole("dialog", { name: "Combo details" });
      await expect(d).toBeVisible();
      // number 1 and 2: the chance all legs win (whole percent) and the payout (multiplier), the same as on the row
      await expect(d.getByTestId("combo-chance-hero")).toHaveText(/^(About \d{1,2}%|Under 1%|Over 99%)$/);
      await expect(d.getByTestId("combo-chance-hero")).toHaveText(chance);
      await expect(d.getByTestId("combo-pays-hero")).toHaveText(pays);
      await expect(d.getByTestId("combo-plain")).toContainText("of the time. Pays");
      const legs = d.getByTestId("combo-leg");
      expect(await legs.count()).toBeGreaterThanOrEqual(2);
      // plain sentences: the chances multiply, the payouts multiply
      await expect(d.getByTestId("combo-how")).toContainText(/bets have to win, so the chances multiply: \d+%( × \d+%)+ ≈/);
      await expect(d.getByTestId("combo-how-pays")).toContainText(/payouts multiply to \d+(\.\d)?x/);
      // the basis is one tap away: closed first, then where each chance comes from
      const why = d.getByTestId("combo-why");
      await expect(why).not.toHaveAttribute("open", "");
      await why.locator("summary").click();
      await expect(d.getByTestId("combo-basis")).toHaveText(/^Where each chance comes from: (Sharp sportsbooks|Market price) \d+%( · (Sharp sportsbooks|Market price) \d+%)+\.$/);
      // number 3 (Kalshi): these fixtures have no Kalshi tickers, so there is no line, and no button promising one
      await expect(d.getByTestId("kalshi-extra")).toHaveCount(0);
      await expect(d.getByRole("button", { name: /Build this combo/ })).toHaveCount(0);   // the tray scores a combo against its price: not for these
      await expect(d.getByText("Bet only what you can afford to lose.").first()).toBeVisible();
      sweep("combo detail", await d.innerText());
      await expect(d.getByText("Polymarket doesn't sell combos")).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}
