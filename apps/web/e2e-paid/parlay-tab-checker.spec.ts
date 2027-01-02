// Free and Pro: the Parlay tab was two buttons and a Premium card, with nothing to do on it (Dec 24). The parlay checker is on the tab itself now.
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

test("Free at 440 px: a parlay is built on the Parlay tab, survives a reload, and coming back to it moves nothing", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await signIn(page, `ptab-${Date.now()}@example.com`);
  const rows = ((await (await page.request.get("/api/markets?limit=20")).json()).rows as { market: { id: string; event_id: string }; side: { side_index: number } }[]);
  const a = rows[0]!, b = rows.find((r) => r.market.event_id !== a.market.event_id)!;
  const legs = page.getByTestId("combo-leg"), upsell = page.getByTestId("combos-upgrade");
  await page.goto("/combos");
  await expect(page.getByTestId("combo-check")).toBeVisible();
  await expect(upsell).toBeVisible();
  await page.goto(`/combos?legs=${a.market.id}:${a.side.side_index},${b.market.id}:${b.side.side_index}`);
  await expect(legs).toHaveCount(2, { timeout: 30_000 });
  await expect(upsell).toHaveCount(0);   // no ad under somebody's parlay
  await expect(page).toHaveURL(/\/combos\?legs=/);
  await page.reload();
  await expect(legs).toHaveCount(2, { timeout: 30_000 });
  await page.goto("/results");
  await page.goto("/combos");
  await expect(legs).toHaveCount(2, { timeout: 30_000 });
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.02);
});
