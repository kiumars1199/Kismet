// Dec 22: "I placed this" on Kalshi bets. My bets told people to tap it, but only Polymarket cards had it.
import { expectPlanActive } from "./checkout";
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

const HOME = "/?x0=1.1&x1=1.5&s=win_prob.desc&t=sports.nfl&ven=kalshi";
const CARD = '[data-kalshi][data-market-id="kalshi:KXNFLGAME-26DEC00-X"]';

test("Kalshi card and detail: Pro logs the bet in one tap at Kalshi's price and it is in My bets; Free sees no button and no 'delayed prices'", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `log-kalshi-${Date.now()}@example.com`);

  await page.goto(HOME);
  await expect(page.locator(CARD)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(CARD).getByTestId("log-bet")).toHaveCount(0);
  await expect(page.getByTestId("bets-subline")).toContainText("bets per range on Free.");   // Kalshi prices are live on every plan
  await expect(page.getByTestId("bets-subline")).not.toContainText("delayed");

  // the star: Free can save a Kalshi bet, see its live price in My list, and open its page from there
  await page.locator(CARD).locator("[data-watch]").click();
  await expect(page.locator(CARD).locator("[data-watch]")).toHaveAttribute("aria-pressed", "true");
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));   // the test data's own day: by today's clock its game has started, and My list then shows no live price
  await page.goto("/watchlist");
  const row = page.locator('[data-row][data-market-id="kalshi:KXNFLGAME-26DEC00-X"]');
  await expect(row).toContainText("Houston");
  await expect(row).toContainText("82%");
  await expect(row).toContainText("Kalshi price");
  await expect(row).toContainText("No change since saved");
  await expect(row).not.toContainText("We say");
  await row.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/m\/kalshi/);
  await expect(page.getByTestId("kalshi-detail").locator("[data-watch]")).toHaveAttribute("aria-pressed", "true");

  await page.clock.setFixedTime(new Date());
  await page.goto("/pricing");
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);

  await page.goto(HOME);
  // Dec 30: on an iPhone the button dropped to a row of its own, on every card: the note takes two lines beside it instead
  const button = (await page.locator(CARD).getByTestId("log-bet").boundingBox())!, note = (await page.locator(CARD).getByTestId("risk-note").boundingBox())!;
  expect(button.x).toBeGreaterThanOrEqual(note.x + note.width);
  expect(button.y).toBeLessThan(note.y + note.height);
  await page.locator(CARD).getByTestId("log-bet").click();
  await expect(page.locator(CARD).getByTestId("log-bet-done")).toContainText("at 82%");   // Kalshi's live ask
  // the amount is the user's default: a different bet is fixed right there, and again in My bets, in dollars (Dec 23)
  type Row = { market_id: string; side_index: number; price: number; fee: number; shares: number };
  const journal = async () => (await (await page.request.get("/api/data")).json()).journal as Row[];
  const paid = async () => { const r = (await journal())[0]; return r ? Math.round(r.shares * (r.price + r.fee) * 100) / 100 : 0; };
  await page.locator(CARD).getByTestId("log-bet-change").click();
  await page.locator(CARD).getByLabel("Amount you bet, in dollars").fill("12.5");
  await page.locator(CARD).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(CARD).getByTestId("log-bet-done")).toContainText("Logged $12.50 at 82%");
  await expect.poll(paid).toBe(12.5);
  const saved = await journal();
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, price: 0.82 });
  expect(saved[0]!.fee).toBeCloseTo(0.07 * 0.82 * 0.18, 6);   // Kalshi's fee, not Polymarket's sports rate

  await page.goto("/bets");
  await expect(page.getByTestId("mybets-open")).toContainText("Houston");
  await expect(page.getByTestId("mybets-open")).toContainText("$12.50");
  await page.getByTestId("mybets-open").getByRole("button", { name: /^Mark result/ }).click();
  await expect(page.getByRole("dialog").getByLabel("How much you bet, in dollars")).toHaveValue("12.5");
  await page.getByRole("dialog").getByLabel("How much you bet, in dollars").fill("20");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(paid).toBe(20);
  await page.goto("/m/kalshi:KXNFLGAME-26DEC00-X");
  await expect(page.getByTestId("kalshi-detail").getByTestId("log-bet-held")).toContainText("In My bets · $20");   // already logged: it says so (Dec 25)
  await expect(page.getByTestId("kalshi-detail").getByTestId("log-bet")).toHaveCount(0);
  await page.getByTestId("kalshi-detail").getByRole("navigation", { name: "Side" }).getByRole("link").nth(1).click();
  await expect(page.getByTestId("kalshi-detail").getByTestId("log-bet")).toBeVisible();   // the other side is another bet
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // the "Log this bet" form on a Polymarket bet's page: a save that fails says so and can be tried again
  await page.goto("/m/6674485");
  const form = page.locator("section[aria-labelledby='log-h']");
  await expect(form).toBeAttached({ timeout: 30_000 });
  await form.evaluate((el) => { for (let p = el.parentElement; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true; });
  await form.getByLabel("Amount in dollars").fill("25");
  await page.route("**/api/data/journal*", (r) => r.abort());
  await form.getByRole("button", { name: "Log this bet" }).click();
  await expect(page.getByTestId("save-failed")).toHaveText("Couldn't save that. Check your connection and try again.");
  await page.unroute("**/api/data/journal*");
  await form.getByRole("button", { name: "Log this bet" }).click();
  await expect(form.getByRole("status")).toContainText("Logged $25 on");
  await expect.poll(async () => (await journal()).filter((r) => r.market_id === "6674485").length).toBe(1);
});
