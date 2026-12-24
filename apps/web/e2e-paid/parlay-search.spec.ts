// Parlay at a phone's width (owner, Dec 23): "I can't search, I can just add from the given ones. And I have to scroll all the way down to
// check a parlay, and it's in really small writing." The list has a search box, and Check a parlay / Check a bet are two full-size buttons
// right under the title, on every plan.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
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
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

async function setPremium(page: Page) {
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: "premium" },
  });
  expect(res.status()).toBeLessThan(300);
}

/** The two check buttons: on the first screen, full size, side by side. */
async function expectCheckButtons(page: Page) {
  const nav = page.getByTestId("parlay-checks");
  for (const [name, href] of [["Check a parlay", "/check/combo"], ["Check a bet", "/check"]] as const) {
    const a = nav.getByRole("link", { name, exact: true });
    await expect(a).toHaveAttribute("href", href);
    const box = (await a.boundingBox())!;
    expect(box.height, `${name}: a full-size button`).toBeGreaterThanOrEqual(48);
    expect(box.width, `${name}: wide`).toBeGreaterThanOrEqual(150);
    expect(box.y + box.height, `${name}: on the first screen, no scrolling`).toBeLessThan(400);
    expect(await a.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), `${name}: readable text`).toBeGreaterThanOrEqual(15);
  }
}

test("Free at 440 px: Check a parlay and Check a bet are big buttons under the title", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `parlay-free-${Date.now()}@example.com`);
  await page.goto("/combos");
  await expectCheckButtons(page);
  await expect(page.getByTestId("parlay-search")).toHaveCount(0);   // the builder, and its search, are Premium's
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});

test("the server lookup behind the search: Premium gets today's matching bets, Free gets none, two characters at least", async ({ page }) => {
  await signIn(page, `parlay-api-${Date.now()}@example.com`);
  const free = await page.request.get("/api/parlays/bets?q=to%20win");
  expect(free.status()).toBe(200);
  expect((await free.json()).bets, "the builder is Premium's").toEqual([]);
  await setPremium(page);
  expect((await page.request.get("/api/parlays/bets?q=a")).status()).toBe(400);
  const res = await page.request.get("/api/parlays/bets?q=to%20WIN");
  expect(res.status()).toBe(200);
  const { bets } = await res.json() as { bets: { title: string; sport: string; game: string; leg: { market_id: string; q_low: number } }[] };
  expect(bets.length).toBeGreaterThan(0);
  expect(bets.length).toBeLessThanOrEqual(20);
  for (const b of bets) {
    expect(`${b.title} ${b.sport}`.toLowerCase()).toContain("to win");
    expect(b.leg.market_id).toBeTruthy();
    expect(b.leg.q_low).toBeGreaterThan(0);
  }
  expect(new Set(bets.map((b) => b.game)).size, "one bet a game, as in the list").toBe(bets.length);
  expect((await (await page.request.get("/api/parlays/bets?q=zzzz%20no%20such%20team")).json()).bets).toEqual([]);
});

test("Premium at 440 px: the search box narrows the list as you type, and no match says so", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `parlay-search-${Date.now()}@example.com`);
  await setPremium(page);
  await page.goto("/combos");
  await expectCheckButtons(page);
  const cards = page.getByTestId("parlay-bet");
  await expect(cards.first()).toBeVisible();
  const all = await cards.count();
  expect(all, "the fixture lists several bets").toBeGreaterThan(2);

  // a word from the first card's title: after typing it, every card left has that word, and there are fewer of them
  const firstTitle = await cards.first().locator("h3").innerText();
  const word = firstTitle.split(/[^A-Za-z]+/).filter((w) => w.length >= 5)[0]!;
  const box = page.getByTestId("parlay-search");
  await box.fill(word.toLowerCase());
  await expect.poll(() => cards.count()).toBeLessThan(all);
  for (const t of await cards.locator("h3").allInnerTexts()) expect(t.toLowerCase()).toContain(word.toLowerCase());

  // the bet found this way keeps its own + Add button (adding itself: e2e/multipliers.spec.ts and e2e/parlay-bar.spec.ts; this fixture's bets have closed)
  await expect(cards.filter({ hasText: firstTitle }).first().getByTestId("parlay-add")).toBeVisible();

  // the × clears the box and the whole list is back
  await page.getByTestId("parlay-search-clear").click();
  await expect(box).toHaveValue("");
  await expect(cards).toHaveCount(all);

  // nothing matches: the page says so, points at the parlay checker, and one tap brings the list back
  await box.fill("zzzz no such team");
  await expect(page.getByTestId("parlay-no-match")).toContainText("No bet in today's games matches");
  await expect(page.getByTestId("parlay-no-match").getByRole("link", { name: "Check it here" })).toHaveAttribute("href", "/check/combo");
  await page.getByRole("button", { name: "Show all bets" }).click();
  await expect(cards).toHaveCount(all);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
