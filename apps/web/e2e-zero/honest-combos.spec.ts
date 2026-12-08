// M4 + Parlay page (overhaul step 5): while nothing validates (e2e-zero/make-fixtures.mjs), /combos lists today's real bets as simple cards and builds a parlay from the ones picked,
// at 390 and 1440 px:
//   - each card is a titled bet with the chance it wins (a whole percent) and its payout (a multiplier), one bet per game, one + Add / Added ✓ button;
//   - two picks give "NN% chance all win · pays X.XXx" and "$10 → $Y", with where the numbers come from one tap away (Details, Why this bet?);
//   - what a visitor reads holds none of: best bet, top pick, edge, value, worth it, a star rating; no cents beyond the "$10 → $Y" line; the bet-button line is there.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const BANNED: [string, RegExp][] = [
  ["best bet", /\bbest bets?\b/i], ["top pick", /\btop picks?\b/i], ["edge", /\bedges?\b/i],
  ["value", /\bvalues?\b/i], ["worth it", /\bworth it\b/i], ["star rating", /[★☆]|\bstar ratings?\b|\b\d\s*stars?\b|\bstars\b/i],
];
const CENTS = /\$\d+\.\d{2}\b|\d\s?¢/;
const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";
const SCAN_S: number = JSON.parse(readFileSync("test-results/zero-fixtures/flags.json", "utf8")).meta.scanned_at;   // one old scan: legs close against the browser clock

/** Banned words everywhere; cents everywhere except the "$10 → $Y" line (the same dollars-and-cents payout the Kalshi card shows). */
const sweep = (label: string, text: string) => {
  for (const [name, re] of BANNED) expect(text.match(re)?.[0] ?? null, `${label}: "${name}"`).toBeNull();
  expect(text.replace(/\$10 → \$[\d,]+\.\d{2}/g, "").match(CENTS)?.[0] ?? null, `${label}: cents`).toBeNull();
};

for (const width of [390, 1440]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("parlay list: real bets, the chance and the payout, plain words", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.setFixedTime(SCAN_S * 1000);
      await page.goto("/combos");
      await expect(page.getByRole("heading", { level: 1, name: "Parlay" })).toBeVisible();
      await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
      const cards = page.getByTestId("parlay-bet");
      const n = await cards.count();
      expect(n).toBeGreaterThanOrEqual(2);
      const titles: string[] = [];
      for (let i = 0; i < Math.min(n, 8); i++) {
        const c = cards.nth(i);
        const title = (await c.locator("h3").innerText()).trim();
        expect(title.length).toBeGreaterThan(3);
        titles.push(title);
        await expect(c).toContainText(/\d{1,2}% chance · pays \d+\.\d{2}x/);
        await expect(c.getByTestId("parlay-add")).toHaveText("+ Add");
      }
      expect(new Set(titles).size, "different bets").toBe(titles.length);
      await expect(page.getByText("Bet only what you can afford to lose.").first()).toBeVisible();
      sweep("/combos", await page.evaluate(() => [document.title, document.body.innerText].join("\n")));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });

    test("parlay totals: the chance all win and the payout in plain sentences, the basis one tap away", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.setFixedTime(SCAN_S * 1000);
      await page.goto("/combos");
      await page.evaluate(() => localStorage.removeItem("me-combo-v1"));
      await page.reload();
      const adds = page.getByTestId("parlay-add");
      await adds.nth(0).click();
      await adds.nth(1).click();
      await expect(page.getByTestId("parlay-totals")).toHaveText(/^\d{1,2}% chance all win · pays \d+\.\d{2}x$/);
      await expect(page.getByTestId("parlay-stake")).toHaveText(/^\$10 → \$[\d,]+\.\d{2}$/);
      const details = page.getByTestId("parlay-details");
      await expect(details).not.toHaveAttribute("open", "");
      await details.locator("summary").click();
      await expect(details).toContainText(/the legs' chances multiply: \d+% × \d+% ≈ \d+%/);
      await expect(details).toContainText("multiplies each bet's payout after fees");
      // a card's own basis
      const card = page.getByTestId("parlay-bet").first();
      await card.getByText("Why this bet?").click();
      await expect(card).toContainText("One bet per game");
      await expect(page.getByText("Bet only what you can afford to lose.").first()).toBeVisible();
      sweep("parlay", await page.evaluate(() => document.body.innerText));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  });
}
