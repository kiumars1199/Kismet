// T-wt3: every plan can reach the combo checker: signed out, Free and Pro, at 390 and 1440, from /check and from the drawer (or /m).
// Premium's tray and suggested combos stay Premium's; Free sees its daily-check note, Pro does not.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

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


const SIZES = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];

async function fromCheck(page: Page) {
  await page.goto("/check");
  const link = page.locator("main").getByRole("link", { name: "Check a parlay" });
  await expect(link).toBeVisible();
  await expect(async () => {   // next dev can still be hydrating when the first tap lands: tap again until the page has moved
    if (!/\/check\/combo/.test(page.url())) await link.click({ timeout: 3_000 });
    await expect(page).toHaveURL(/\/check\/combo$/, { timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Parlay checker" })).toBeVisible();
}
/** Signed in: a card's drawer on /bets. */
async function fromDrawer(page: Page) {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Market details" });
  await expect(async () => {   // a tap before the page has hydrated just follows the link: tap again until the drawer is open
    if (!(await dialog.isVisible())) await page.locator("[data-row] h3 a").first().click({ timeout: 3_000 });
    await expect(dialog).toBeVisible({ timeout: 6_000 });
  }).toPass({ timeout: 60_000 });
  const link = dialog.getByRole("link", { name: "Add to parlay checker" });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: /^Add to parlay/ })).toHaveCount(0);   // the Premium tray is not shown to Free or Pro
  // next dev can still be hydrating when the first tap lands: tap again until the page has moved
  await expect(async () => {
    if (!/\/check\/combo/.test(page.url())) await link.click({ timeout: 3_000 });
    await expect(page).toHaveURL(/\/check\/combo\?(m|legs)=/, { timeout: 8_000 });   // the page turns ?m= into ?legs= once the leg is in
  }).toPass({ timeout: 60_000 });
  await expect(page.getByTestId("combo-leg"), `note: ${await page.getByTestId("combo-note").innerText().catch(() => "?")}`).toHaveCount(1, { timeout: 30_000 });
}

test("signed out: /check and a bet's page lead to the parlay checker at 390 and 1440", async ({ page }) => {
  test.setTimeout(180_000);
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `wt3-${Date.now()}` });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto("/about");   // Dec 8: no Check tab; a signed-out visitor reaches /check from the footer
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Check a bet" })).toHaveAttribute("href", "/check");
    await fromCheck(page);
    await page.goto("/m/6674492");   // the signed-out teaser page
    const link = page.getByRole("link", { name: "Add to parlay checker" });
    await expect(link).toBeVisible();
    await expect(async () => {
      if (!/\/check\/combo/.test(page.url())) await link.click({ timeout: 3_000 });
      await expect(page).toHaveURL(/\/check\/combo\?(m=|legs=)6674492/, { timeout: 8_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 30_000 });
    await page.evaluate(() => sessionStorage.clear());
  }
});

test("Free, then Pro: both reach the parlay checker from /check and the drawer; /combos says what they have; only Free sees the check note", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, `wt3-${Date.now()}@example.com`);
  const ids = ((await (await page.request.get("/api/markets?limit=20")).json()).rows as { market: { id: string }; side: { side_index: number } }[]);
  expect(ids.length).toBeGreaterThanOrEqual(2);

  for (const plan of ["free", "pro"] as const) {
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await fromCheck(page);
      await page.evaluate(() => sessionStorage.clear());
      await fromDrawer(page);
      await page.evaluate(() => sessionStorage.clear());
      // /combos: the checker is theirs, suggested combos and the tray are Premium's
      await page.goto("/combos");
      const box = page.getByTestId("combos-upgrade");
      await expect(box).toContainText("With Premium, today's bets are listed here too: tap two or more to see what they pay together, and the chance that all of them win.");
      await expect(page.getByTestId("combo-check")).toBeVisible();   // the checker is on the page itself (Dec 24)
      await expect(page).toHaveURL(/\/combos$/);
    }
    // the check note: two legs make "Check this combo" appear
    for (const [i, r] of ids.slice(0, 2).entries()) {   // a full load each: the first leg is kept in sessionStorage for the second
      await page.goto(`/check/combo?m=${r.market.id}&side=${r.side.side_index}`);
      await expect(page.getByTestId("combo-leg")).toHaveCount(i + 1, { timeout: 30_000 });
    }
    if (plan !== "free") {   // no daily limit: the answer comes by itself (Dec 24)
      await expect(page.getByTestId("combo-mult")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("combo-check-btn")).toHaveCount(0);
    } else await expect(page.getByTestId("combo-check-btn")).toBeVisible();
    if (plan === "free") await expect(page.getByTestId("combo-free-note")).toHaveText("Free includes 1 check a day (a bet or a parlay); this parlay counts as one.");
    else await expect(page.getByTestId("combo-free-note")).toHaveCount(0);
    await page.evaluate(() => sessionStorage.clear());
    if (plan === "free") {
      await page.goto("/pricing");
      await page.getByTestId("checkout-pro").click();
      await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
      await expectPlanActive(page);
    }
  }
});

// Review of #89: Free's limit box is part of the result (inside it), so it never pushes the legs down; no shift > 0.02 at 390 or 1440.
test("Free: the daily-limit box sits inside the result and moves nothing (CLS < 0.02 at 390 and 1440)", async ({ page }) => {
  test.setTimeout(240_000);
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `wt3-limit-${Date.now()}` });
  await signIn(page, `wt3-limit-${Date.now()}@example.com`);
  const rows = ((await (await page.request.get("/api/markets?limit=20")).json()).rows as { market: { id: string }; side: { side_index: number } }[]);
  // use the day's one check, so the combo below hits the limit
  const used = await page.request.post("/api/check", { data: { m: rows[0]!.market.id, side: 0 }, headers: { Origin: new URL(page.url()).origin } });
  expect(used.status()).toBe(200);
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto("/check/combo");
    await page.evaluate(() => sessionStorage.clear());
    for (const [i, r] of rows.slice(1, 3).entries()) {
      await page.goto(`/check/combo?m=${r.market.id}&side=${r.side.side_index}`);
      await expect(page.getByTestId("combo-leg")).toHaveCount(i + 1, { timeout: 30_000 });
    }
    await page.waitForTimeout(800);
    // Where the legs sit on the page, not on the screen: the click below may scroll the button into view (it does at 390x844 since the
    // One bet / Parlay switch made the page 66px taller), and a scroll is not the legs being pushed.
    const legsY = async () => (await page.getByTestId("combo-legs").boundingBox())!.y + (await page.evaluate(() => window.scrollY));
    const legsTop = await legsY();
    const before = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    await page.getByTestId("combo-check-btn").click();
    const box = page.getByTestId("check-upgrade");
    await expect(box).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(800);
    expect(await page.getByRole("region", { name: "Parlay result" }).getByTestId("check-upgrade").count(), "inside the result").toBe(1);
    expect(await legsY()).toBe(legsTop);
    const delta = (await page.evaluate(() => (window as unknown as { __cls: number }).__cls)) - before;
    console.log(`limit box CLS at ${size.width}px: ${delta.toFixed(4)}`);
    expect(delta).toBeLessThan(0.02);
  }
});

// Review of #92, updated Dec 8: the tabs are Today, Parlay, My bets. From 1024 px they sit in the top bar (signed out:
// How it works, Pricing); below that they are in the bottom bar. At 768, 1024, 1100, 1280 and 1440, for signed out, Free,
// Pro and Premium: the second tab (Parlay, signed out Pricing) leads to its page, the top bar stays one 64 px row, no nav item clips, and the search box (signed in, from 768) is
// at least 120 px wide.
const HEADER_SIZES = [768, 1024, 1100, 1280, 1440];
async function headerAt(page: Page, w: number, path: string, plan: string) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(path);
  await expect(page.locator("header")).toBeVisible();
  await page.waitForTimeout(plan === "signed out" ? 400 : 1500);   // the search box and bell load after the first paint
  const want = plan === "signed out" ? "Pricing" : "Parlay";
  const m = await page.evaluate((want) => {
    const header = document.querySelector("header")!;
    const nav = header.querySelector("nav[aria-label=Main]") as HTMLElement;
    const link = [...nav.querySelectorAll("a")].find((a) => a.textContent?.trim() === want) as HTMLAnchorElement | undefined;
    const search = header.querySelector("[role=combobox]")?.closest("div[class*='max-w-']") as HTMLElement | null;
    return {
      h: Math.round(header.getBoundingClientRect().height), clipped: nav.scrollWidth > nav.clientWidth + 1,
      search: search ? Math.round(search.getBoundingClientRect().width) : null,
      href: link?.getAttribute("href") ?? null, shown: !!link && link.getBoundingClientRect().width > 0,
    };
  }, want);
  const tag = `${plan} at ${w}px`;
  console.log(`header ${tag}: ${want} ${m.shown ? "shown" : "hidden"}, height ${m.h}, search ${m.search}, nav clipped ${m.clipped}`);
  expect(m.href, tag).toBe(plan === "signed out" ? "/pricing" : "/combos");
  expect(m.shown, `the second tab is in the top bar from 1024 (${tag})`).toBe(w >= 1024);
  expect(m.h, `the top bar is one 64 px row (${tag})`).toBeLessThanOrEqual(65);
  expect(m.clipped, `no nav item clips (${tag})`).toBe(false);   // T-wt3c: no plan clips its nav at 768 to 1440
  if (plan !== "signed out") expect(m.search ?? 0, `search at least 120 px (${tag})`).toBeGreaterThanOrEqual(120);
  if (w < 1024) await expect(page.locator("nav.fixed[aria-label=Main]").getByRole("link", { name: want, exact: true })).toHaveAttribute("href", plan === "signed out" ? "/pricing" : "/combos");
}

test("header: Parlay is a tab (top bar from 1024, bottom bar below), and the top bar stays one row, unclipped, with room to search (signed out, Free, Pro, Premium)", async ({ page }) => {
  test.setTimeout(540_000);
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `wt3-hdr-${Date.now()}` });
  for (const w of HEADER_SIZES) await headerAt(page, w, "/about", "signed out");
  await signIn(page, `wt3-hdr-${Date.now()}@example.com`);
  for (const [plan, next] of [["free", "pro"], ["pro", "premium"], ["premium", null]] as const) {
    for (const w of HEADER_SIZES) await headerAt(page, w, "/", plan);
    if (next === "pro") {
      await page.goto("/pricing");
      await page.getByTestId("checkout-pro").click();
      await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
      await expectPlanActive(page);
    } else if (next === "premium") {   // a Premium comp through the mock database (service role), as the f05 topics spec does
      const me = await (await page.request.get("/api/me")).json();
      const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
        headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: "premium" },
      });
      expect(res.status()).toBeLessThan(300);
      expect((await (await page.request.get("/api/me")).json()).tier).toBe("premium");
    }
  }
});

// Review of #92 (T-89c): the same steps as the demo spec, for a signed-in Free account (its /api/me answer adds the check note and
// once read 0.1008 on the 2nd leg): first leg, 2nd leg and scoring each < 0.02 at 390 and 1440, five runs each.
test("Free: first leg, 2nd leg and scoring each shift the page < 0.02 at 390 and 1440 (5 runs each)", async ({ page }) => {
  test.setTimeout(480_000);
  await signIn(page, `wt3-cls-${Date.now()}@example.com`);
  const rows = ((await (await page.request.get("/api/markets?limit=20")).json()).rows as { market: { id: string; event_id: string }; side: { side_index: number } }[]);
  const [a, b] = rows.filter((r, i) => rows.findIndex((x) => x.market.event_id === r.market.event_id) === i);
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  // next dev can abort a load that lands while it compiles: load again (the retry is a fresh load, so its CLS is its own)
  const go = async (url: string) => { try { await page.goto(url); } catch { await page.goto(url); } };
  const cls = () => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const worst = { first: 0, second: 0, scoring: 0 };
    for (let run = 0; run < 5; run++) {
      await go("/check");
      await page.evaluate(() => sessionStorage.clear());
      await go(`/check/combo?m=${a!.market.id}&side=${a!.side.side_index}`);
      await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 30_000 });
      await page.waitForTimeout(800);
      worst.first = Math.max(worst.first, await cls());
      await go(`/check/combo?m=${b!.market.id}&side=${b!.side.side_index}`);
      await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 30_000 });
      await expect(page.getByTestId("combo-free-note")).toHaveText(/Free includes 1 check a day/, { timeout: 30_000 });
      await page.waitForTimeout(800);
      const second = await cls();
      worst.second = Math.max(worst.second, second);
      await page.getByTestId("combo-check-btn").click();
      await expect(page.getByTestId("combo-score")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(800);
      worst.scoring = Math.max(worst.scoring, (await cls()) - second);
    }
    console.log(`T-89c Free CLS at ${size.width}px, worst of 5: first ${worst.first.toFixed(4)}, 2nd ${worst.second.toFixed(4)}, scoring ${worst.scoring.toFixed(4)}`);
    expect(worst.first).toBeLessThan(0.02);
    expect(worst.second).toBeLessThan(0.02);
    expect(worst.scoring).toBeLessThan(0.02);
  }
});

// T-wt3b: Free's note before the check and the box after the limit open with the same sentence, and after the 429 the legs keep the
// chance and payout they were scored with.
test("Free: note and limit box say one thing; after the limit the legs keep their chance and payout", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `wt3b-free-${Date.now()}@example.com`);
  const all = ((await (await page.request.get("/api/markets?limit=20")).json()).rows as { market: { id: string; event_id: string }; side: { side_index: number } }[]);
  const [a, b, c] = all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i);
  const q = (rs: typeof all) => rs.map((r) => `${r.market.id}:${r.side.side_index}`).join(",");
  await page.goto(`/check/combo?legs=${q([a!, b!])}`);
  await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByTestId("combo-free-note")).toHaveText("Free includes 1 check a day (a bet or a parlay); this parlay counts as one.", { timeout: 30_000 });
  await page.getByTestId("combo-check-btn").click();
  await expect(page.getByTestId("combo-score")).toBeVisible({ timeout: 30_000 });   // the day's check, used
  // add a third bet in the same page (no reload), the way a card's Link does it: a different set, so the limit answers 429
  const next = `/check/combo?m=${encodeURIComponent(c!.market.id)}&side=${c!.side.side_index}`;
  await page.evaluate((u) => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push(u), next);
  await expect(page.getByTestId("combo-leg")).toHaveCount(3, { timeout: 30_000 });
  await page.getByTestId("combo-check-btn").click();
  const box = page.getByTestId("check-upgrade");
  await expect(box).toBeVisible({ timeout: 30_000 });
  await expect(box).toContainText("Free includes 1 check a day (a bet or a parlay), and you've used it.");
  expect(await box.innerText()).toContain("Pro and Premium check as many bets and parlays as you like.");
  const subs = await page.getByTestId("combo-leg").locator("p").filter({ hasText: /^Bet / }).allInnerTexts();
  expect(subs.slice(0, 2).every((t) => /% chance/.test(t) && /pays /.test(t)), `the first two legs keep their numbers: ${subs.join(" | ")}`).toBe(true);
});

// T-wt3d: a shared link (&check=1) loads the legs; for signed-out and Free visitors it does NOT score by itself (the day's one check is
// theirs to spend with a tap); Pro and Premium keep the automatic score.
const shared = (legs: { market: { id: string }; side: { side_index: number } }[]) => `/check/combo?legs=${legs.map((r) => `${r.market.id}:${r.side.side_index}`).join(",")}&check=1`;
test("a shared link scores nothing for a signed-out or Free visitor until they tap; Pro scores it on open", async ({ page, browser }) => {
  test.setTimeout(420_000);
  const posts: string[] = [];
  const watch = (p: Page) => p.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/check/combo") posts.push(r.url()); });
  // signed out
  const anon = await browser.newContext({ extraHTTPHeaders: { "x-e2e-device": `wt3d-${Date.now()}` } });
  const ap = await anon.newPage();
  watch(ap);
  // two fixture markets from different events (signed out has no market list to pick from), and a third for the day's one check
  const two = [{ market: { id: "6674492" }, side: { side_index: 0 } }, { market: { id: "7078474" }, side: { side_index: 1 } }];
  const third = "7077573";
  await ap.goto(shared(two));
  await expect(ap.getByTestId("combo-leg")).toHaveCount(2, { timeout: 30_000 });
  await expect(ap.getByTestId("combo-check-btn")).toBeVisible();
  await ap.waitForTimeout(4_000);
  expect(posts, "signed out: no check before the tap").toHaveLength(0);
  expect(new URL(ap.url()).searchParams.get("check")).toBeNull();
  await ap.getByTestId("combo-check-btn").click();
  await expect(ap.getByTestId("combo-score")).toBeVisible({ timeout: 30_000 });
  expect(posts).toHaveLength(1);
  await anon.close();
  // Free, with the day's check already used: the link shows the legs, not the 429 box
  posts.length = 0;
  await signIn(page, `wt3d-${Date.now()}@example.com`);
  watch(page);
  const useCheck = async () => expect((await page.request.post("/api/check", { data: { m: third, side: 0 }, headers: { Origin: new URL(page.url()).origin } })).status()).toBe(200);
  await useCheck();
  await page.goto(shared(two));
  await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 30_000 });
  await page.waitForTimeout(4_000);
  expect(posts, "Free: no check before the tap").toHaveLength(0);
  await expect(page.getByTestId("check-upgrade")).toHaveCount(0);
  await useCheck();   // the limit is per UTC day: a run that crossed midnight since the first one had a fresh check (Dec 23); the same bet again the same day is free
  await page.getByTestId("combo-check-btn").click();
  await expect(page.getByTestId("check-upgrade")).toBeVisible({ timeout: 30_000 });   // the tap is theirs to spend: now the limit answers
  expect(posts).toHaveLength(1);
  // Pro (a comp through the mock database): the link scores itself
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: "pro" },
  });
  expect(res.status()).toBeLessThan(300);
  expect((await (await page.request.get("/api/me")).json()).tier).toBe("pro");
  posts.length = 0;
  await page.goto(shared(two));
  await expect(page.getByTestId("combo-score")).toBeVisible({ timeout: 60_000 });   // no tap
  expect(posts.length).toBeGreaterThanOrEqual(1);
});
