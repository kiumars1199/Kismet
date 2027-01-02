// Gate 2: the payout the user picked in onboarding ("~2x") is the range Best bets opens on, decided on the server so the first HTML is
// already on that tab (no shift); with none saved it opens on the first range.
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

test("payout preference ~2x: Best bets opens on 1.5–3x, in the first HTML", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `g2-pref-${Date.now()}@example.com`);
  // no preference yet: the first range
  const html = await (await page.request.get("/")).text();
  expect(html).toMatch(/data-testid="range-safer"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-testid="range-safer"/);
  await page.goto("/onboarding");
  const two = page.getByTestId("payout-pref").getByRole("button", { name: "~2x" });
  await expect(async () => {   // step 2 of onboarding holds the payout question (retry until hydrated)
    if (!(await two.isVisible())) await page.getByRole("button", { name: "Next" }).click({ timeout: 3_000 });
    await expect(two).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");   // the signed-in repo is in place (a tap before /api/me answers saves on the device only)
  await two.click();
  await expect(two).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await expect.poll(async () => (await (await page.request.get("/api/data")).json()).profile?.payout_pref, { timeout: 30_000 }).toBe("mid");
  // finish onboarding, as a user does; the profile write lands (the repo saves in the background), then the server-rendered home opens on 1.5–3x
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Show my list" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"), { timeout: 60_000 });
  await expect.poll(async () => /data-testid="range-mid"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-testid="range-mid"/.test(await (await page.request.get("/")).text()), { timeout: 60_000 }).toBe(true);
  await page.goto("/");
  await expect(page.getByTestId("range-mid")).toHaveAttribute("aria-selected", "true");
  await page.waitForTimeout(1_500);
  await expect(page.getByTestId("range-mid")).toHaveAttribute("aria-selected", "true");   // the client keeps the same range (no refetch to another tab)
  // a topic named in the URL (its own view, no range), then All sports: back on the preferred 1.5–3x, not 1.1–1.5x
  await page.goto("/?t=sports.soccer");
  const all = page.getByRole("group", { name: "Sport" }).getByRole("button", { name: "All sports" });
  await expect.poll(() => all.evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps$"))), { timeout: 30_000 }).toBe(true);
  await page.getByRole("button", { name: "Skip tour" }).click({ timeout: 5_000 }).catch(() => {});   // the first-run tour, if it opens
  await all.click();
  await expect(page).not.toHaveURL(/[?&]t=/, { timeout: 30_000 });
  await expect(page.getByTestId("range-mid")).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
  // Dec 23: setup says "You can change it anytime": Settings changes it, and a tap on Today (fetched ahead before the change) opens the new range
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const opens = page.getByRole("radiogroup", { name: "Today opens on" }).or(page.getByRole("group", { name: "Today opens on" }));
  // a range with bets in it: 3x+ has none in the sample data, and Today rightly moves on from an empty range (it passed or failed by timing)
  await opens.getByText("1.1–1.5x", { exact: true }).click();
  await expect.poll(async () => (await (await page.request.get("/api/data")).json()).profile?.payout_pref, { timeout: 30_000 }).toBe("safer");
  await page.waitForTimeout(500);
  await page.locator('nav[aria-label="Main"] a[href="/"]:visible').click();
  await expect(page.getByTestId("range-safer")).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
});

// Gate 2 re-run: onboarding with a sport picked AND "~2x" lands on /?view=flags&fav=1&t=… (the saved topics only). Those params are not the
// user's own range, so the payout preference still applies: the 1.5–3x tab, and no 1.1x rows.
test("onboarding with a sport and ~2x lands on the saved topics inside 1.5–3x", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/login");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  const email = `g2-pref-topics-${Date.now()}@example.com`;
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  // Premium (mock database, service role): every NFL Best bet lists, not Free's day sample
  const me = await (await page.request.get("/api/me")).json();
  const comp = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: "premium" },
  });
  expect(comp.status()).toBeLessThan(300);
  await page.reload();
  await page.waitForLoadState("networkidle");
  const sport = page.getByRole("button", { name: /^Soccer/ });   // the paid fixtures have soccer Best bets in 1.1–1.5x and in 1.5–3x
  await expect(sport).toContainText("open", { timeout: 60_000 });
  await sport.click();
  await expect(sport).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  const two = page.getByTestId("payout-pref").getByRole("button", { name: "~2x" });
  await expect(async () => {
    if (!(await two.isVisible())) await page.getByRole("button", { name: "Next" }).click({ timeout: 3_000 });
    await expect(two).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  await two.click();
  await expect(two).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await expect.poll(async () => (await (await page.request.get("/api/data")).json()).profile?.payout_pref, { timeout: 30_000 }).toBe("mid");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Show my list" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"), { timeout: 60_000 });
  expect(page.url()).toMatch(/fav=1/);
  expect(page.url()).not.toMatch(/[?&]x0=/);   // the landing URL names no range: the preference supplies it
  await expect(page.getByTestId("range-mid")).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
  const html = await (await page.request.get(new URL(page.url()).pathname + new URL(page.url()).search)).text();
  expect(html).toMatch(/data-testid="range-mid"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-testid="range-mid"/);   // in the first HTML
  await expect(page.locator("article[data-row]").first()).toBeVisible({ timeout: 30_000 });
  for (const t of await page.locator("article[data-row] [data-slot=pays]").allInnerTexts()) {
    const x = parseFloat(t);
    expect(x, t).toBeGreaterThanOrEqual(1.5);
    expect(x, t).toBeLessThan(3);
  }
});
