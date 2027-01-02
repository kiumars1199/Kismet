// M2b: the honest home. On a no-validation day (e2e-zero/make-fixtures.mjs: every flag tier "edge", meta.tiers.best 0, a few sports markets
// carrying a sharp-sportsbook fair chance) the four bottom tabs, /, /pricing and /about at 390, 820 and 1440 px:
//   - the home lists real bets in each payout range, each row with ONE plain chance line, "Sharp sportsbooks: N%" or "Market price: N%";
//   - what a visitor reads (innerText, the page title and the descriptions) holds none of: Best bet(s), TOP PICK, edge, value, worth it, a star rating.
// Whole words, case-insensitive (the same rule as lib/banned.ts HONEST_BANNED).
import { expect, test, type Page } from "@playwright/test";

const BANNED: [string, RegExp][] = [
  ["best bet", /\bbest bets?\b/i], ["top pick", /\btop picks?\b/i], ["edge", /\bedges?\b/i],
  ["value", /\bvalues?\b/i], ["worth it", /\bworth it\b/i], ["star rating", /[★☆]|\bstar ratings?\b|\b\d\s*stars?\b|\bstars\b/i],   // "Star a bet" (the save button) is not a rating
];
const CHANCE = /^(Sharp sportsbooks|Market price): \d{1,2}%$/;   // the detail's line
const ROW_CHANCE = /^\d{1,2}% chance · pays \d+(\.\d+)?x$/;   // step 7: a row says it the way the Kalshi card does; the source is in "Why this bet?" (data-chance-basis)
const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";
const HONEST_LINE = "No bet beats its price right now. These are the most likely winners at each payout.";
const WIDTHS = [390, 820, 1440];
const TABS = ["/", "/combos", "/check", "/bets"];

/** What a visitor reads: the visible text, the title and the meta descriptions. */
async function readable(page: Page): Promise<string> {
  return page.evaluate(() => [
    document.title,
    ...[...document.querySelectorAll('meta[name="description"],meta[property^="og:"],meta[name^="twitter:"]')].map((m) => m.getAttribute("content") ?? ""),
    document.body.innerText,
  ].join("\n"));
}
async function clean(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const res = await page.goto(path);
  expect(res?.status(), `${path} answers`).toBeLessThan(400);
  await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});   // the market pages call /api/book, which can't be reached in CI
  const text = await readable(page);
  for (const [label, re] of BANNED) expect(text.match(re)?.[0] ?? null, `${path}: "${label}" on the page`).toBeNull();
  expect(errors, `${path}: page errors`).toEqual([]);
}

test("the API agrees: nothing validates, and the home's list is the open bets, honest", async ({ request }) => {
  const meta = await (await request.get("/api/meta")).json();
  expect(meta.meta.tiers.best).toBe(0);
  const home = await (await request.get("/api/flags?x0=1.1&x1=1.5&s=win_prob.desc&bt=1&ps=50")).json();
  expect(home.honest).toBe(true);
  expect(home.total).toBeGreaterThan(0);
});

for (const width of WIDTHS) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("home: each payout range lists bets with one plain chance line, most likely first, and the honest line", async ({ page }) => {
      await clean(page, "/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
      await expect(page.getByText(HONEST_LINE)).toBeVisible();
      let sharp = 0;
      for (const [key, label] of [["safer", "1.1–1.5x"], ["mid", "1.5–3x"], ["big", "3x+"]] as const) {
        await page.getByTestId(`range-${key}`).click();
        await expect(page.getByTestId(`range-${key}`)).toHaveAttribute("aria-selected", "true");
        await expect(page).toHaveURL(/x0=/);
        const rows = page.locator("article[data-testid=bet-card]");
        await expect(rows.first(), `${label} has bets`).toBeVisible();
        await expect(page.getByTestId("bets-list")).toHaveAttribute("aria-busy", "false");   // the first screen of cards comes a moment before the rest
        const lines = await rows.locator('[data-slot="chance-line"]').allInnerTexts();
        expect(lines.length, `${label}: a chance line on every row`).toBe(await rows.count());
        const pct: number[] = [];
        for (const l of lines) { expect(l, label).toMatch(ROW_CHANCE); pct.push(Number(l.match(/(\d+)%/)![1])); }
        sharp += await rows.and(page.locator('[data-chance-basis="sharp"]')).count();
        // Today: the cards sit under sport headings (most bets first); inside a sport, highest chance first (no headings: the whole list)
        const groups = page.getByTestId("sport-group");
        const lists = (await groups.count()) ? await groups.evaluateAll((els) => els.map((e) => [...e.querySelectorAll('[data-slot="chance-line"]')].map((n) => Number((n.textContent ?? "").match(/(\d+)%/)![1])))) : [pct];
        for (const l of lists) expect(l, `${label}: highest chance first`).toEqual([...l].sort((a, b) => b - a));
        await expect(rows.first()).not.toContainText(/TOP PICK/i);
        for (const t of await rows.locator('[data-slot="pays"]').allInnerTexts()) expect(t, label).toMatch(/^\d+(\.\d+)?x$/);   // a multiplier, never cents
        const text = await readable(page);
        for (const [l, re] of BANNED) expect(text.match(re)?.[0] ?? null, `${label}: "${l}"`).toBeNull();
      }
      expect(sharp, "some bets carry the sharp-sportsbook line").toBeGreaterThan(0);
      await expect(page.getByText("Bet only what you can afford to lose.").first()).toBeHidden().catch(() => {});   // under the bet button, in the detail
    });

    test("home: the filter sheet says nothing a no-validation day can't stand behind", async ({ page }) => {
      await clean(page, "/");
      await page.getByTestId("filters-button").click();
      const sheet = page.getByRole("dialog", { name: "Filters" });
      await expect(sheet).toBeVisible();
      const text = await sheet.innerText();
      expect(text.length, "the sheet has content").toBeGreaterThan(50);
      for (const [label, re] of BANNED) expect(text.match(re)?.[0] ?? null, `filter sheet: "${label}"`).toBeNull();
      await expect(sheet.getByText("Price check")).toHaveCount(0);
    });

    test("the tabs, then /pricing and /about", async ({ page }) => {
      for (const path of [...TABS, "/pricing", "/about"]) await clean(page, path);
    });

    test("the tab bar names the home Today", async ({ page }) => {
      await page.goto("/combos");
      await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" }).first()).toBeVisible();
    });
  });
}

test("a bet's detail says where its chance comes from and keeps the bet-button line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  await page.getByTestId("range-mid").click();
  const row = page.locator("article[data-testid=bet-card]").first();
  await expect(row).toBeVisible();
  await row.locator("h3 a").click();
  const d = page.getByRole("dialog", { name: "Market details" });
  await expect(d.getByTestId("ice-hero")).toBeVisible({ timeout: 30_000 });
  await expect(d.getByTestId("chance-line")).toHaveText(CHANCE);
  const text = await d.innerText();
  for (const [label, re] of BANNED) expect(text.match(re)?.[0] ?? null, `detail: "${label}"`).toBeNull();
  await expect(d.getByText("Bet only what you can afford to lose.").first()).toBeVisible();
});

// The plan's done-check: on a no-validation day the built pages hold none of the banned words, not just the four tabs.
test.describe("the rest of the site, 390px", () => {
  test.use({ viewport: { width: 390, height: 900 } });
  for (const path of ["/results", "/results/all", "/check/combo", "/markets", "/watchlist", "/alerts", "/tools", "/onboarding", "/contact", "/disclaimer"])
    test(`${path} reads plainly`, async ({ page }) => { await clean(page, path); });
  test("/llms.txt reads plainly", async ({ request }) => {
    const text = await (await request.get("/llms.txt")).text();
    for (const [label, re] of BANNED) expect(text.match(re)?.[0] ?? null, `llms.txt: "${label}"`).toBeNull();
  });
});
