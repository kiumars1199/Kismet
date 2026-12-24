// Check a bet (Dec 24): the daily-limit answer was never read by the page, so its request never finished in the browser.
import { expect, test } from "./fixtures";

test("the limit card's request finishes: nothing is left open on the page", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check?m=6417673&side=0");
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });

  const open = new Set<string>();
  page.on("request", (r) => { if (r.url().includes("/api/check")) open.add(r.url()); });
  const done = (r: { url(): string }) => void open.delete(r.url());
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  await page.goto("/check?m=6640103&side=0");
  await expect(page.getByTestId("check-upgrade")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => [...open], { timeout: 15_000 }).toEqual([]);
});
