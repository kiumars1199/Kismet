// K1 (owner, Dec 5): with Kalshi data on (playwright.paid.config.ts: KALSHI_DATA_PERMISSION=true) the home lists Kalshi bets first, each with
// "Bet on Kalshi", and every Kalshi number equals Kalshi's own live quote, exactly. The live quotes come from the in-app Kalshi stand-in
// (app/e2e-mock/[...path]/route.ts, KALSHI_API_BASE): KXNFLGAME-26DEC00-X Yes 0.8200, KXINXU-26DEC17-X Yes 0.5250 (a sub-cent price).
// The paid run keeps the home on the Polymarket list by default (KALSHI_HOME_DEFAULT=0, so the older Polymarket flows keep their specs); these
// tests ask for Kalshi with ven=kalshi, exactly what the default does when it is on.
// The crawled fixture says 84c and 54c for them, so a row that shows the crawl instead of the live quote fails here.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("signed out: the landing names Kalshi", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today's bets most likely to win");
  await expect(page.getByTestId("landing-hero")).toContainText("Kalshi is a US site where you bet on sports and events.");
  // the samples, steps and FAQ say Kalshi too: Kalshi price and after-fee payout, "Bet on Kalshi" and the risk line under it
  const hero = page.getByTestId("landing-bets").getByTestId("bet-card").first();
  await expect(hero).toHaveAttribute("data-venue", "kalshi");
  await expect(hero.getByTestId("venue-button")).toHaveText("Bet on Kalshi");
  await expect(hero).toContainText("Bet only what you can afford to lose.");
  await expect(hero.locator('[data-slot="pays"]')).toHaveText(/^\d+\.\d\dx$/);
  await expect(page.getByTestId("landing-steps")).toContainText("Bet on Kalshi. Kismet never places bets for you.");
  await expect(page.getByTestId("landing-faq")).toContainText("Kalshi (or Polymarket)");
  await expect(page.locator("main")).not.toContainText("Bet on Polymarket");
});

test("home: Kalshi bets first, live Kalshi price and payout to the digit, Bet on Kalshi, Free included", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k1-${Date.now()}@example.com`);   // a new account is Free: the live Kalshi price is not delayed or banded for it

  // 1.1-1.5x, NFL: Texans Yes. Kalshi's live ask is 0.8200 (the crawl said 84c): price 82%, payout 1 / (0.82 + 0.07 x 0.82 x 0.18) = 1.20x, after Kalshi's fee
  await page.goto("/?x0=1.1&x1=1.5&s=win_prob.desc&t=sports.nfl&ven=kalshi");
  await page.getByTestId("filters-button").click();   // Today: the Kalshi / Polymarket switch is inside the one Filters sheet
  await expect(page.getByTestId("venue-switch").getByRole("button", { name: "Kalshi" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  const texans = page.locator('[data-kalshi][data-market-id="kalshi:KXNFLGAME-26DEC00-X"]');
  await expect(texans).toBeVisible({ timeout: 30_000 });
  await expect(texans.locator('[data-slot="chance-line"]')).toHaveText("82% chance · pays 1.20x");
  await expect(texans.locator('[data-slot="pays"]')).toHaveText("1.20x");
  const bet = texans.getByTestId("venue-button");
  await expect(bet).toHaveText("Bet on Kalshi");
  await expect(bet).toHaveAttribute("href", "https://kalshi.com/markets/kxnflgame/x/kxnflgame-26dec00");
  await expect(texans.getByTestId("risk-note")).toHaveText("Bet only what you can afford to lose.");
  await expect(texans.locator("[data-kalshi-credit] a")).toHaveAttribute("href", "https://kalshi.com");
  await texans.getByText("Why this bet?").click();
  await expect(texans.getByTestId("kalshi-fee-line")).toContainText(/Kalshi fee: about \d+¢ a contract, already in the payout above\./);
  await expect(texans.getByTestId("kalshi-age")).toHaveCount(0);   // a live quote carries no age note
  // no Polymarket row sits in this list and no cents anywhere but that one fee line
  await expect(page.locator('[data-row]:not([data-kalshi])')).toHaveCount(0);

  // 1.5-3x, S&P: Kalshi quotes a sub-cent ask, 0.5250: the price reads 52.5% and the payout comes from the exact value, 1 / (0.525 + fee) = 1.84x
  await page.goto("/?x0=1.5&x1=3&s=win_prob.desc&t=finance.finance-updown&ven=kalshi");
  const spx = page.locator('[data-kalshi][data-market-id="kalshi:KXINXU-26DEC17-X"]');
  await expect(spx).toBeVisible({ timeout: 30_000 });
  await expect(spx.locator('[data-slot="chance-line"]')).toHaveText("52.5% chance · pays 1.84x");
  await expect(spx.locator('[data-slot="pays"]')).toHaveText("1.84x");

  // the switch: Polymarket is one tap away and puts ven=polymarket in the URL
  await page.getByTestId("filters-button").click();
  await page.getByTestId("venue-switch").getByRole("button", { name: "Polymarket" }).click();
  await expect(page).toHaveURL(/ven=polymarket/);
  await expect(page.locator("[data-kalshi]")).toHaveCount(0);
});

test("a crawled price (no live quote) says how old it is", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k1-old-${Date.now()}@example.com`);
  // KXNFLGAME-26DEC01-X (Chiefs) has no mock quote: the page keeps the crawled 57c and says so
  await page.goto("/?x0=1.5&x1=3&s=win_prob.desc&t=sports.nfl&ven=kalshi");
  const chiefs = page.locator('[data-kalshi][data-market-id="kalshi:KXNFLGAME-26DEC01-X"]');
  await expect(chiefs).toBeVisible({ timeout: 30_000 });
  await chiefs.getByText("Why this bet?").click();
  await expect(chiefs.getByTestId("kalshi-age")).toContainText(/^Kalshi price .* old$/);
});

test("never a dead end: a sport and a day with no Kalshi bets still show the next open games", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k1-near-${Date.now()}@example.com`);
  // NFL, a closing window nothing falls in (Marc, Dec 8: soccer + "closes today" said no results in every range)
  await page.goto("/?x0=1.1&x1=1.5&s=win_prob.desc&t=sports.nfl&ven=kalshi&cf=1&ct=2");
  // one message, never two (Dec 24): "No open bets right now" showed first and was swapped for the sport's own line a moment later
  await page.addInitScript(() => { new MutationObserver(() => { if (document.querySelector('[data-testid="ice-empty"]')) (window as { sawIceEmpty?: boolean }).sawIceEmpty = true; }).observe(document, { childList: true, subtree: true }); });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No open bets in NFL right now", { timeout: 60_000 });
  expect(await page.evaluate(() => (window as { sawIceEmpty?: boolean }).sawIceEmpty)).toBeUndefined();
  const near = page.getByTestId("kalshi-nearest");
  await expect(near).toBeVisible({ timeout: 30_000 });
  await expect(near.getByRole("heading", { level: 2 })).toHaveText("Next games in this sport");
  await expect(near.getByTestId("bet-card").first()).toHaveAttribute("data-venue", "kalshi");
});

test("an empty payout range says so and offers the next one; it never says nothing is open while other ranges have bets", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k1-range-${Date.now()}@example.com`);
  // the 3x+ range answers empty for this page: the first time the page goes to a range with bets by itself, the second time it stays and says so
  await page.route(/\/api\/flags\?.*x0=3(&|$)/, async (r) => { const res = await r.fetch(); const j = await res.json(); await r.fulfill({ response: res, json: { ...j, total: 0, total_groups: 0, rows: [], groups: undefined } }); });
  await page.goto("/?ven=kalshi");
  await expect(page.getByTestId("range-safer")).not.toContainText(/\b0 bets\b/, { timeout: 60_000 });
  const big = page.getByTestId("range-big");
  await big.click();
  await expect(big).toHaveAttribute("aria-selected", "false", { timeout: 30_000 });
  await big.click();
  const empty = page.getByTestId("ice-empty");
  await expect(empty.getByRole("heading")).toHaveText(/^No 3x\+ bets right now$/, { timeout: 30_000 });
  await expect(empty).not.toContainText("Nothing is open to bet on");
  await empty.getByRole("button", { name: /^See .+ bets$/ }).click();
  await expect(page.locator("[data-row]").first()).toBeVisible({ timeout: 30_000 });
});
