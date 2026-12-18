// T-wt2b (walk-through 2): a new Free user whose only topic has NO best bets today still gets a full first screen: today's free (top 3 of each payout range)
// bets under an h1 that says so, a filter bar that describes the cards, the "Your topics" pill, and a tour that opens over a card
// without scrolling the h1 away. And a plain topic filter says "this filter", not "your topics", with the locked card in view.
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
const CANDIDATES = ["sports.nba", "sports.nhl", "sports.mlb", "sports.tennis", "sports.golf", "sports.f1", "sports.mma", "crypto.btc", "crypto.eth", "politics.us", "finance.fed", "culture.movies"];

/** A topic with no best bets at all today (Free's /api/flags says total 0). Found from the data. */
async function zeroTopic(page: Page) {
  for (const t of CANDIDATES) {
    const r = (await (await page.request.get(`/api/flags?t=${encodeURIComponent(t)}`)).json()) as Flags;
    if (r.free_daily !== undefined && r.total === 0) return t;
  }
  return null;
}
/** A topic with bets today (M2b: Free then always sees that topic's top bets, the top 3 of each payout range). */
async function topicWithBets(page: Page) {
  const all = (await (await page.request.get("/api/flags")).json()) as Flags;
  for (const t of Object.keys(all.facets.topics).slice(0, 60)) {
    const r = (await (await page.request.get(`/api/flags?t=${encodeURIComponent(t)}`)).json()) as Flags;
    if (r.free_daily !== undefined && r.total > 0) return { t, total: r.total, shown: r.rows.length };
  }
  return null;
}
const setTopics = async (page: Page, topic: string) => {
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/profiles?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { favorite_topics: [topic] },
  });
  expect(res.status()).toBeLessThan(300);
};
const watchCls = () => {
  const w = window as unknown as { __cls: number };
  w.__cls = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
};

for (const { w, h } of SIZES) {
  test(`new Free user, only topic has no best bets today, at ${w}px: the free cards under a matching h1, honest filter bar, pill kept, tour over a card, CLS < 0.1`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(watchCls);
    await signUp(page, `wt2b-zero-${w}-${Date.now()}@example.com`);
    const topic = await zeroTopic(page);
    expect(topic, "a topic with no best bets today").not.toBeNull();
    await setTopics(page, topic!);
    await page.getByRole("button", { name: "Skip setup" }).click();   // finishing lands on Best bets filtered to the chosen topics
    await page.waitForURL(/fav=1/, { timeout: 60_000 });

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(/^No open bets in .+ right now\. Here are today's free bets\.$/, { timeout: 60_000 });
    await expect(page.locator("article[data-row]").first()).toBeVisible({ timeout: 30_000 });
    const shown = await page.locator("article[data-row]").count();
    expect(shown, "today's free bets: the top 3 of each payout range").toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(9);
    // the filter bar describes the cards: no topic chip, a count of the bets shown
    await expect(page.getByTestId("bar-sport")).toHaveCount(0);   // the bar has no Sport or topic dropdown any more (owner, Dec 5): it cannot name the topics
    await expect(page.getByTestId("bar-count")).toHaveText(new RegExp(`^Showing ${shown} of `));
    await expect(page.getByRole("link", { name: "Remove filter: Your topics" })).toBeVisible();   // the pill stays

    // the tour's first step opens over a card, and the h1 that explains the screen stays in view
    const tour = page.getByRole("dialog", { name: "A bet" });
    await expect(tour).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(800);
    // T-wt2f: the spotlit card is visible, the tour card neither covers it nor sits under the phone tab bar; at 1440 the heading stays in view
    const spot = (await page.getByTestId("tour-spot").boundingBox())!;
    const tcard = (await tour.boundingBox())!;
    const nav = page.locator('nav.fixed[aria-label="Main"]');
    const navTop = (await nav.isVisible()) ? (await nav.boundingBox())!.y : h;
    expect(spot.y + 6, "the spotlit card's top is on screen").toBeGreaterThanOrEqual(0);
    if (w < 1024) expect(spot.y + spot.height - 6, "the spotlit card ends above the tab bar").toBeLessThanOrEqual(navTop + 0.5);
    // 100 px (was 120): the filter bar is back on top, always open (owner, Dec 4), and a card row is about 104 px tall, so its title and chance still show
    else expect(navTop - (spot.y + 6), "at 1440 the heading wins: at least 100 px of the card shows").toBeGreaterThanOrEqual(100);
    expect(tcard.y + tcard.height, "the tour card is above the tab bar").toBeLessThanOrEqual(navTop + 0.5);
    const hit = Math.min(spot.x + spot.width - 6, tcard.x + tcard.width) - Math.max(spot.x + 6, tcard.x) > 0 && Math.min(spot.y + spot.height - 6, tcard.y + tcard.height) - Math.max(spot.y + 6, tcard.y) > 0;
    expect(hit, "the tour card does not cover the card it points at").toBe(false);
    if (w >= 1024) {
      const box = (await h1.boundingBox())!;
      expect(box.y, "the h1 is not scrolled off the top").toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, "the h1 is on screen").toBeLessThanOrEqual(h);
    }
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    console.log(`first screen at ${w}px: CLS ${cls.toFixed(4)}`);
    expect(cls).toBeLessThan(0.1);
  });

  test(`plain topic filter (no 'Your topics') at ${w}px: the topic's free bets, never the "aren't in" screen, the rest behind Pro`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: w, height: h });
    // M2b: Free's allowance is the top 3 of each payout range of the list the page shows, the same for everyone, so a topic with bets
    // always shows Free some of them. (Before, Free was a random 10 a day and a topic could hold none of them.)
    await signUp(page, `wt2b-plain-${w}-${Date.now()}@example.com`);
    const found = await topicWithBets(page);
    expect(found, "a topic with bets").not.toBeNull();
    expect(found!.shown, "Free sees some of the topic's bets").toBeGreaterThan(0);
    expect(found!.shown, "never more than 3 per payout range").toBeLessThanOrEqual(9);
    await page.getByRole("button", { name: "Skip setup" }).click();
    await page.waitForURL(/\/(bets)?(\?|$)/, { timeout: 60_000 });
    await page.goto(`/?view=flags&t=${encodeURIComponent(found!.t)}`);
    await expect(page.locator("article[data-row]").first()).toBeVisible({ timeout: 60_000 });
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).not.toHaveText(/aren't in|None of today's free bets/);
    expect(await h1.innerText()).not.toMatch(/your topics/i);
    if (found!.total > found!.shown) {
      const locked = page.getByTestId("locked-bets");
      await expect(locked).toBeVisible();
      expect(await locked.innerText()).not.toMatch(/None of today's free bets/);
    }
  });
}
