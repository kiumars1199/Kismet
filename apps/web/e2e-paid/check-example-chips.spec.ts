// Check a bet opened as a blank box (Dec 24): nothing to tap. "Try:" chips name sports with open bets; one tap searches.
import { expect, test } from "./fixtures";

test("signed out at 440 px: the empty page offers one-tap searches, and a tap shows bets", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check");
  const row = page.getByTestId("check-examples");
  const chips = row.getByRole("button");
  await expect(chips.first()).toBeVisible({ timeout: 30_000 });
  const n = await chips.count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(3);
  for (const b of await chips.all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  const word = (await chips.first().innerText()).trim();
  await expect(async () => {   // a tap before hydration does nothing: tap until the box takes the word
    await chips.first().click({ timeout: 2_000 }).catch(() => {});
    await expect(page.getByLabel("Market link or words")).toHaveValue(word, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("check-hits").locator("li").first()).toBeVisible({ timeout: 30_000 });
  await expect(row).toHaveCount(0);
});

test("a bet opened by its link shows no chips", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check?m=6417673&side=0");
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-examples")).toHaveCount(0);
});
