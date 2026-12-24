// K2: a Kalshi bet's detail page ("Why this bet?"): /m/kalshi:<ticker>, opened by tapping the row. Every number equals the in-app Kalshi stand-in's
// live quote exactly (KXNFLGAME-26DEC00-X Yes 0.8200 / No 0.1900, KXINXU-26DEC17-X Yes 0.5250 sub-cent); a bet it does not answer for keeps the
// crawled price and says how old it is.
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

test("tap a Kalshi row: the detail shows the live quote exactly, the basis, Bet on Kalshi", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k2-${Date.now()}@example.com`);
  await page.goto("/?x0=1.1&x1=1.5&s=win_prob.desc&t=sports.nfl&ven=kalshi");
  const texans = page.locator('[data-kalshi][data-market-id="kalshi:KXNFLGAME-26DEC00-X"]');
  await expect(texans).toBeVisible({ timeout: 30_000 });
  await texans.getByTestId("kalshi-open").click();
  await expect(page).toHaveURL(/\/m\/kalshi(%3A|:)KXNFLGAME-26DEC00-X/);
  const d = page.getByTestId("kalshi-detail");
  await expect(d.locator('[data-slot="price"]')).toHaveText("82%");
  await expect(d.locator('[data-slot="pays"]')).toHaveText("1.20x");
  await expect(d.locator('[data-slot="chance-line"]')).toHaveCount(0);   // no sportsbook chance: the price above is shown once, not repeated
  await expect(d.getByTestId("kalshi-fee-line")).toContainText(/Kalshi fee: about \d+¢ a contract, already in the payout above\./);
  await expect(d.getByTestId("kalshi-age")).toHaveCount(0);
  await expect(page).toHaveTitle("Colts at Texans: Houston to win · Kismet");   // the tab names the bet
  await expect(d.getByText("Closes")).toBeVisible();
  await expect(d.getByTestId("venue-button")).toHaveText("Bet on Kalshi");
  await expect(d.getByTestId("risk-note")).toHaveText("Bet only what you can afford to lose.");
  await d.getByText("Why this bet?").click();
  await expect(d.getByTestId("kalshi-payout-basis")).toContainText("Kalshi's own buy price");
  // the No side: 0.1900 -> 19%, 1 / (0.19 + fee) = 4.98x
  await d.getByRole("link", { name: /^Not |^No$/ }).click();
  await expect(d.locator('[data-slot="price"]')).toHaveText("19%");
  await expect(d.locator('[data-slot="pays"]')).toHaveText("4.98x");
  await expect(page.getByText("Market analytics, not financial advice.")).toBeVisible();
});

test("detail: a sub-cent quote reads one decimal and its payout comes from the exact ask", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k2-sub-${Date.now()}@example.com`);
  await page.goto("/m/kalshi%3AKXINXU-26DEC17-X?side=0");
  const d = page.getByTestId("kalshi-detail");
  await expect(d.locator('[data-slot="price"]')).toHaveText("52.5%");
  await expect(d.locator('[data-slot="pays"]')).toHaveText("1.84x");
});

test("detail: a bet the quote service does not answer keeps the crawled price and says its age; an unknown bet is a 404", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `k2-old-${Date.now()}@example.com`);
  await page.goto("/m/kalshi%3AKXNFLGAME-26DEC01-X?side=0");
  await expect(page.getByTestId("kalshi-age")).toContainText(/^Kalshi price .* old$/);
  const res = await page.goto("/m/kalshi%3ANOPE-1");
  expect(res?.status()).toBe(404);
});

test("a shared Kalshi link: signing in comes back to the side that was shared", async ({ page }) => {
  await page.goto(`/m/${encodeURIComponent("kalshi:KXNFLGAME-26DEC00-X")}?side=1`);
  // Dec 23: a visitor lands on Sign up, which says why; its "Log in" link keeps the bet and the side too
  await expect(page).toHaveURL(/\/signup\?next=/);
  const bet = "/m/kalshi%3AKXNFLGAME-26DEC00-X?side=1";
  expect(new URL(page.url()).searchParams.get("next")).toBe(bet);
  // Dec 24: the page names the bet, for the side that was shared (it said only "this bet")
  await expect(page.getByTestId("signup-bet")).toHaveAttribute("title", /^Colts at Texans: /);
  await expect(page.getByTestId("signup-bet")).toHaveText(/^Sign up free to see: Colts at Texans/);
  await expect(page.getByTestId("signup-wall")).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Log in" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(bet)}`);
});

test("Check a bet: a pasted Kalshi link opens that bet; a team's name finds it on Kalshi", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `k2-check-${Date.now()}@example.com`);
  await page.goto("/check");
  await page.getByLabel("Market link or words").fill("https://kalshi.com/markets/kxnflgame/professional-football-game/kxnflgame-26dec00-x");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page).toHaveURL(/\/m\/kalshi(%3A|:)KXNFLGAME-26DEC00-X\?side=0/, { timeout: 20_000 });
  await expect(page.getByTestId("kalshi-detail").locator('[data-slot="price"]')).toHaveText("82%");

  await page.goto("/check");
  await page.getByLabel("Market link or words").fill("Texans");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const hit = page.getByTestId("check-hits").getByRole("button").first();
  await expect(hit).toContainText("Houston to win");
  await expect(hit).toContainText("Kalshi");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await hit.click();
  await expect(page).toHaveURL(/\/m\/kalshi(%3A|:)KXNFLGAME-26DEC00-X/);
});
