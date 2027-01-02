// Dec 24: an idea that never went live made the All bets table a separate download. The page looked ready, but a computer's first click did
// nothing until that file came; the next try made the page jump (0.49). This holds every separate piece back for a second.
import { expect, test } from "@playwright/test";

test("on a computer: a click as the page appears works, and nothing jumps", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    (window as never as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as never as { __cls: number }).__cls += (e as never as { value: number }).value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route(/_next\/static\/chunks\/\d+\.[^/]+\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 1000)); await r.continue().catch(() => {}); });
  await page.goto("/markets", { waitUntil: "commit" });
  await page.getByRole("button", { name: /Hiding long shots/ }).click();
  await expect(page).toHaveURL(/wp=0(&|$)/);
  await page.goto("/markets");
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as never as { __cls: number }).__cls)).toBeLessThan(0.05);
});
