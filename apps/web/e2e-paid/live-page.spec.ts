// Live page (overhaul step 8): games in progress with Kalshi's price right now. Pro and Premium only, gated on the server (page and /api/live).
// The two live games come from e2e-paid/make-fixtures.mjs (started an hour and two hours ago); their prices from the in-app Kalshi stand-in.
import path from "node:path";
import { expect, test, type Page } from "./fixtures";

const SHOTS = process.env.LIVE_SHOTS;   // optional: a folder for the 390x844 screenshots
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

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

async function comp(page: Page, tier: "pro" | "premium") {
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: tier },
  });
  expect(res.status()).toBeLessThan(300);
  expect((await (await page.request.get("/api/me")).json()).tier).toBe(tier);
}

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("Pro: the label, two live games (newest start first), Kalshi price and payout after fee, no ranking", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `live-pro-${Date.now()}@example.com`);
  await comp(page, "pro");
  await page.goto("/live");
  await expect(page.getByTestId("live-label")).toHaveText("Live: Kalshi's price right now. No sportsbook chance during the game.");
  const games = page.getByTestId("live-game");
  await expect(games).toHaveCount(2);
  // the game that started an hour ago comes before the one that started two hours ago
  await expect(games.nth(0)).toHaveAttribute("data-game", "26DEC08SACDEN");
  await expect(games.nth(1)).toHaveAttribute("data-game", "26DEC08BOSTOR");
  await expect(games.nth(0).getByRole("heading")).toHaveText("Sacramento at Denver");
  // neutral order: the game winners (by ticker), then the total
  const lines = games.nth(0).getByTestId("live-line");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0)).toHaveAttribute("data-ticker", "KXNBAGAME-26DEC08SACDEN-DEN");
  await expect(lines.nth(0).locator('[data-slot="title"]')).toHaveText("Denver to beat Sacramento");
  await expect(lines.nth(0).locator('[data-slot="price"]')).toHaveText("Kalshi price 39%");
  await expect(lines.nth(0).locator('[data-slot="pays"]')).toHaveText("pays 2.46x");   // 1 / (0.39 + 0.07 x 0.39 x 0.61)
  await expect(lines.nth(2).locator('[data-slot="price"]')).toHaveText("Kalshi price 52.5%");
  await expect(lines.nth(2).locator('[data-slot="pays"]')).toHaveText("pays 1.84x");
  await expect(lines.nth(0).getByTestId("venue-button")).toHaveText("Bet on Kalshi");
  await expect(lines.nth(0).getByTestId("venue-button")).toHaveAttribute("href", "https://kalshi.com/markets/kxnbagame/x/kxnbagame-26dec08sacden");
  await expect(games.nth(0).getByTestId("risk-note")).toHaveText("Bet only what you can afford to lose.");
  // no model / sportsbook numbers, no ranking words, no cents sign
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/¢|edge|value|best bet|most likely|sportsbook chance(?! during)|★/i);
  // phone layout: no sideways scroll, one header, tap targets >= 44 px, no link inside a <summary>
  expect(await noSideways(page)).toBe(true);
  await expect(page.locator("header")).toHaveCount(1);
  for (const b of await page.getByTestId("venue-button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("summary a")).toHaveCount(0);
  await expect(page.getByText("Market analytics, not financial advice. Based on past results. 18+.")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "live-pro-390.png"), fullPage: true });
  // the API: same body, never cached by a shared cache
  const api = await page.request.get("/api/live");
  expect(api.status()).toBe(200);
  expect(api.headers()["cache-control"]).toContain("no-store");
  expect((await api.json()).games.map((g: { key: string }) => g.key)).toEqual(["26DEC08SACDEN", "26DEC08BOSTOR"]);
  // it refreshes by itself (about every 10 s)
  await page.waitForResponse((r) => r.url().endsWith("/api/live") && r.status() === 200, { timeout: 25_000 });
});

test("the Menu lists Live after Results, and there is no fourth tab", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `live-menu-${Date.now()}@example.com`);
  await comp(page, "premium");
  await page.goto("/live");
  await page.getByRole("button", { name: "Menu" }).click();
  const links = await page.getByRole("link").allInnerTexts();
  const flat = links.map((t) => t.replace(/\s+/g, " ").trim());
  const results = flat.findIndex((t) => t.startsWith("Results"));
  expect(results).toBeGreaterThanOrEqual(0);
  expect(flat[results + 1]).toMatch(/^Live/);
  await expect(page.getByRole("navigation").getByRole("link", { name: /^(Today|Parlay|My bets)$/ })).toHaveCount(3);
});

test("Free: one small Pro card, no live prices on the page, 403 from the API; signed out: 401 and nothing on the front page", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signIn(page, `live-free-${Date.now()}@example.com`);
  await page.goto("/live");
  const card = page.getByTestId("live-upgrade");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Live bets are on Pro");
  await expect(card.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  await expect(page.getByTestId("live-game")).toHaveCount(0);
  await expect(page.getByText("Kalshi price")).toHaveCount(0);
  expect(await page.content()).not.toContain("KXNBAGAME-26DEC08SACDEN");
  expect(await noSideways(page)).toBe(true);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "live-free-390.png"), fullPage: true });
  const api = await page.request.get("/api/live");
  expect(api.status()).toBe(403);
  expect(JSON.stringify(await api.json())).not.toMatch(/KX|games|ask/);
  // signed out
  const out = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const anon = await out.newPage();
  expect((await out.request.get("/api/live")).status()).toBe(401);
  await anon.goto("/live");
  await expect(anon).toHaveURL(/\/signup/);
  await anon.goto("/");
  expect(await anon.content()).not.toMatch(/Live bets|\/live"|Kalshi price right now/);
  await out.close();
});
