// Dec 25: on a slow connection the foot of My list and My bets was in view while the page said "Loading…", and jumped when the bets landed.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

async function signUp(page: Page, email: string) {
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

test("My list and My bets stay still while the account loads", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUp(page, `steady-${Date.now()}@example.com`);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);
  await page.goto("/watchlist");
  await page.getByLabel("Search for a bet to save").fill("texans");
  await page.getByTestId("add-hit").first().getByRole("button", { name: "Save" }).click();
  await expect(page.locator("li[data-row]")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("li[data-row]")).toHaveCount(1);   // saved in the account, not only on screen

  await page.addInitScript(() => {
    const w = window as unknown as { moved: number };
    w.moved = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number }[]) w.moved += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  let release = () => {};
  let held = Promise.resolve();
  await page.route(/\/api\/data$/, async (r) => { await held; await r.continue(); });
  for (const [path, loading, landed] of [["/watchlist", "Loading your list…", "li[data-row]"], ["/bets", "Loading your bets…", "[data-testid=mybets-empty]"]] as const) {
    held = new Promise<void>((ok) => { release = ok; });
    await page.goto(path);
    await expect(page.getByText(loading)).toBeVisible({ timeout: 30_000 });
    release();
    await expect(page.locator(landed)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved), `${path} moved`).toBeLessThan(0.03);
  }
});
