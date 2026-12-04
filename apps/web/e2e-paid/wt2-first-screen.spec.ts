// Walk-through 2 dry run: a new Free user's first screens.
//  1. The topics they pick can have none of today's Free sample: the first screen shows today's free bets under a plain
//     heading (cards, not just words), and the topic pill stays.
//  2. The tour's first step opens over a card, never over an empty list.
//  3. Onboarding step 1 does not shift when the "N open" counts arrive (CLS < 0.05).
import { expect, test, type Page } from "./fixtures";

async function signUp(page: Page, email: string) {
  await page.goto("/login");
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
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
}

const SIZES = [{ w: 390, h: 844 }, { w: 1440, h: 900 }];
type Flags = { rows: unknown[]; total: number; free_daily?: number; facets: { topics: Record<string, number> } };

/** A topic with bets today. M2b: Free's allowance is the top 3 of each payout range of the list the page shows, so a topic with bets
 *  always shows Free some of them (the old "none of your sample is in your topics" screen can't happen any more). */
async function topicWithBets(page: Page) {
  const all = (await (await page.request.get("/api/flags")).json()) as Flags;
  for (const t of Object.keys(all.facets.topics).slice(0, 60)) {
    const r = (await (await page.request.get(`/api/flags?t=${encodeURIComponent(t)}`)).json()) as Flags;
    if (r.free_daily !== undefined && r.total > 0) return { t, r };
  }
  return null;
}

for (const { w, h } of SIZES) {
  test(`new Free user, a topic with bets, at ${w}px: that topic's free bets (top 3 per payout range), pill kept, tour over a card`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: w, height: h });
    await signUp(page, `wt2-free-${w}-${Date.now()}@example.com`);
    const found = await topicWithBets(page);
    expect(found, "a topic with bets").not.toBeNull();
    expect(found!.r.rows.length, "Free sees some of the topic's bets").toBeGreaterThan(0);
    expect(found!.r.rows.length, "never more than 3 per payout range").toBeLessThanOrEqual(9);
    const me = await (await page.request.get("/api/me")).json();
    const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/profiles?user_id=eq.${me.user.id}`, {
      headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { favorite_topics: [found!.t] },
    });
    expect(res.status()).toBeLessThan(300);
    await page.getByRole("button", { name: "Skip setup" }).click();   // finishing lands on the home filtered to the chosen topics
    await page.waitForURL(/fav=1/, { timeout: 60_000 });

    await expect(page.locator("article[data-row]").first()).toBeVisible({ timeout: 60_000 });   // the topic's own cards
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/None of today's free bets|aren't in/);
    await expect(page.getByRole("link", { name: "Remove filter: Your topics" })).toBeVisible();   // the topic pill stays

    // tour step 1 opens only over a rendered card
    const tour = page.getByRole("dialog", { name: "A bet" });
    await expect(tour).toBeVisible({ timeout: 30_000 });
    expect(await page.locator("article[data-row]").count(), "a card is on screen when the tour opens").toBeGreaterThan(0);
  });

  test(`onboarding step 1 at ${w}px: CLS < 0.05 once the counts arrive`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: w, height: h });
    await signUp(page, `wt2-cls-${w}-${Date.now()}@example.com`);
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; })
        .observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/onboarding");   // a fresh load: the counts are fetched after first paint
    await expect(page.getByText(/\d+ open/).first()).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_500);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    console.log(`CLS onboarding step 1 at ${w}px: ${cls.toFixed(4)}`);
    expect(cls).toBeLessThan(0.05);
  });
}
