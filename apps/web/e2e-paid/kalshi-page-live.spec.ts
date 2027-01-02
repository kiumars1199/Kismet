// Dec 26: a Kalshi bet's page kept the price it opened with. Bet on Kalshi, look around, come back: it is Kalshi's price now, and nothing moved.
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
/** The tab goes to the background and comes back `min` minutes later. */
const away = (page: Page, min: number) => page.evaluate((ms) => {
  const real = Date.now, set = (v: string) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
  set("hidden");
  Date.now = () => real.call(Date) + ms;
  set("visible");
  Date.now = real;
}, min * 60_000);

test("Kalshi bet page: back after 3 minutes shows Kalshi's price now, and nothing moves", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `kalshi-live-${Date.now()}@example.com`);
  const id = encodeURIComponent("kalshi:KXNFLGAME-26DEC00-X");
  let asked = 0;
  await page.route(`**/api/markets/${id}`, async (r) => {   // the real answer, with the price Kalshi has moved to
    asked++;
    const res = await r.fetch(), body = await res.json();
    const s = body.market.sides[0], at = s.xvenue.at + 180;
    await new Promise((f) => setTimeout(f, 600));   // a phone network: meanwhile the old price stands there with its age
    Object.assign(s, { ask: 0.75, fee: 0.07 * 0.75 * 0.25, xvenue: { ...s.xvenue, ask: 0.75, at } });
    await r.fulfill({ response: res, json: body });
  });
  await page.goto(`/m/${id}?side=0`);
  const d = page.getByTestId("kalshi-detail"), price = d.locator('[data-slot="price"]');
  await expect(price).toHaveText("82%");
  await page.waitForLoadState("networkidle");
  expect(asked).toBe(0);
  await d.getByText("Why this bet?").click();
  const before = await page.getByTestId("venue-button").boundingBox();
  // where the button was after every change of the page, also in between (Jan 1: the line with the price's age pushed it down and back up)
  await page.evaluate(() => {
    const w = window as unknown as { tops: number[]; ages: number };
    w.tops = []; w.ages = 0;
    new MutationObserver(() => {
      w.tops.push(document.querySelector('[data-testid="venue-button"]')!.getBoundingClientRect().top);
      if (document.querySelector('[data-testid="kalshi-age"]')) w.ages++;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await away(page, 3);
  await expect(price).toHaveText("75%");
  const seen = await page.evaluate(() => { const w = window as unknown as { tops: number[]; ages: number }; return { tops: [...new Set(w.tops)], ages: w.ages }; });
  expect(seen.ages).toBeGreaterThan(0);   // the age was said while the new price was on its way
  expect(seen.tops).toEqual([before!.y]);
  await expect(d.locator('[data-slot="pays"]')).toHaveText("1.31x");
  await expect(d.locator('[data-slot="stake"]')).toHaveText("$10 → $13.10");
  await expect(d.getByTestId("kalshi-payout-basis")).toBeVisible();   // what they had open stays open
  expect(await page.getByTestId("venue-button").boundingBox()).toEqual(before);
  expect(asked).toBe(1);
});

test("Today: back after 3 minutes the cards show Kalshi's price now, each card where it was", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `kalshi-list-live-${Date.now()}@example.com`);
  let asked = 0;
  await page.route("**/api/markets/some?**", async (r) => {
    asked++;
    const res = await r.fetch(), body = await res.json();
    for (const m of Object.values(body.markets) as { sides: { ask: number; xvenue?: { ask: number; at: number } }[] }[])
      for (const s of m?.sides ?? []) if (s.xvenue) { s.ask = s.xvenue.ask = 0.8; s.xvenue.at += 180; }
    await r.fulfill({ response: res, json: body });
  });
  await page.goto("/?ven=kalshi&view=flags");
  const cards = page.locator('[data-testid="bet-card"][data-kalshi]');
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  const look = () => cards.evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return [e.getAttribute("data-market-id"), b.top, b.height]; }));
  const before = await look();
  expect(before.length).toBeGreaterThan(1);
  expect(asked).toBe(0);   // opening the list asks for nothing more
  await away(page, 3);
  await expect(cards.first().locator('[data-slot="pays"]')).toHaveText("1.23x");   // 1 / (0.80 + 0.07 x 0.80 x 0.20)
  await expect(cards.first().locator('[data-slot="stake"]')).toHaveText("$10 → $12.33");
  expect(await look()).toEqual(before);
  expect(asked).toBe(1);
});
