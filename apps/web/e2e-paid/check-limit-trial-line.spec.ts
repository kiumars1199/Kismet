// Check a bet's limit card (Dec 24): it sent visitors to the plans without saying the paid plans start with 7 free days.
import { expect, test } from "./fixtures";

test("signed out at 440 px: the limit card says the first 7 days are free, and nothing moves when the line fills in", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check?m=6417673&side=1");                       // the day's one free check
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });

  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/check?m=7077573&side=0");                       // a second one: the limit
  const card = page.getByTestId("check-upgrade");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("check-trial")).toHaveText("On Pro or Premium, your first 7 days are free. Cancel anytime.");   // signed out, "Sign up free" is beside it (Jan 1)
  await expect(card.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls), "layout shift").toBeLessThan(0.01);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  // the plans page it leads to makes the same offer
  await card.getByRole("link", { name: "See plans" }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  // (there it also says what comes after the 7 days, in that plan's price: Jan 1)
  await expect(page.getByText(/^New here\? Your first 7 days are free, then \$[\d.,]+ a (year|month)\. Cancel anytime\.$/).first()).toBeVisible();
});
