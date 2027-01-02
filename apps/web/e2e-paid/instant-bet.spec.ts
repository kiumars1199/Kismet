// Marc, Dec 22 ("disgustingly quick"): a tapped Kalshi bet shows itself at once, from what its card already says, while its page is on the way;
// when the page lands nothing moves. The page is held for 2 s here, standing in for a slow phone connection.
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

for (const w of [440, 1440]) {
  test(`a tapped Kalshi bet is there at once and stays put when its page lands (${w}px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 956 });
    await signIn(page, `instant-${w}-${Date.now()}@example.com`);
    await page.goto("/?ven=kalshi&view=flags");
    const card = page.locator("[data-row][data-kalshi]").first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    const title = (await card.locator("[data-slot=title]").innerText()).trim();
    const pays = (await card.locator("[data-slot=pays]").innerText()).trim();
    await page.route(/\/m\/kalshi/, async (route) => { await new Promise((r) => setTimeout(r, 2_000)); await route.continue().catch(() => {}); });
    await card.getByTestId("kalshi-open").click();
    const early = page.getByTestId("opening");
    await expect(early.locator("[data-slot=title]")).toHaveText(title, { timeout: 1_000 });
    await expect(early.locator("[data-slot=pays]")).toHaveText(pays);
    const at = (sel: string) => page.locator(sel).boundingBox();
    const before = { title: await at("[data-testid=opening] [data-slot=title]"), pays: await at("[data-testid=opening] [data-slot=pays]") };
    const real = page.locator("main [data-testid=kalshi-detail]");
    await expect(real).toBeVisible({ timeout: 30_000 });
    await expect(early).toHaveCount(0);
    expect(new URL(page.url()).pathname).toMatch(/^\/m\/kalshi/);
    await expect(real.locator("[data-slot=title]")).toHaveText(title);
    const after = { title: await at("main [data-testid=kalshi-detail] [data-slot=title]"), pays: await at("main [data-testid=kalshi-detail] [data-slot=pays]") };
    for (const k of ["title", "pays"] as const) {
      expect(Math.abs(after[k]!.y - before[k]!.y), `${k} stays put`).toBeLessThanOrEqual(2);
      expect(Math.abs(after[k]!.x - before[k]!.x), `${k} stays put`).toBeLessThanOrEqual(2);
    }
  });
}

test("a payout tab shows its bets with no request: they came with the tab's count", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `instant-tabs-${Date.now()}@example.com`);
  const lists: string[] = [];
  page.on("response", (r) => { if (new URL(r.url()).pathname === "/api/flags") lists.push(r.url()); });
  await page.goto("/?ven=kalshi&view=flags");
  await expect.poll(() => lists.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  await page.getByRole("button", { name: "Skip tour" }).click({ timeout: 4_000 }).catch(() => {});
  await expect(page.getByTestId("range-mid")).toContainText(/\d+ bets?/);
  const before = lists.length;
  await page.getByTestId("range-mid").click();
  const pays = page.locator("[data-row] [data-slot=pays]");
  await expect.poll(async () => { const x = (await pays.allInnerTexts()).map(parseFloat); return x.length > 0 && x.every((v) => v >= 1.5 && v < 3); }, { timeout: 5_000 }).toBe(true);
  expect(lists.slice(before).filter((u) => /x0=1\.5/.test(u)), "the tab's list was already here").toEqual([]);
});
