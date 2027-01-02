// Search results in Check a bet (Dec 28, five-second review): a first-time visitor saw rows under a big "Check" button with nothing
// saying the rows are what to tap. A line above them says so (it was read out only), and each row ends in a "›".
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the rows are introduced on screen, each ends in a chevron, and nothing moves when they arrive", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `rows-${Date.now()}` });
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  const box = page.getByLabel("Bet link or words");
  const freeLine = page.getByText(/Free plan: 1 check a day/);
  const y0 = (await freeLine.boundingBox())!.y;
  await box.fill("nfl");
  const rows = page.getByTestId("check-hits").getByRole("button");
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const n = await rows.count();
  const found = page.getByTestId("check-found");
  // signed out is Free's one check a day: when every bet found would use it, the line says so before the tap (Jan 2)
  await expect(found).toHaveText(n === 1 ? "1 bet found. Tap it to check it." : new RegExp(`^${n} bets found\\. (Tap one to check it|Today's free check covers one)\\.$`));
  expect((await found.boundingBox())!.height, "one line").toBeLessThanOrEqual(24);
  await expect(found).toBeVisible();
  expect((await found.boundingBox())!.y, "above the rows").toBeLessThan((await rows.first().boundingBox())!.y);
  expect(Math.abs((await freeLine.boundingBox())!.y - y0), "the line above did not move").toBeLessThanOrEqual(1);
  for (let i = 0; i < n; i++) {
    // a drawn chevron (two borders of an empty box), with no character for a screen reader to read out
    const after = await rows.nth(i).evaluate((el) => { const c = getComputedStyle(el, "::after"); return { content: c.content, w: parseFloat(c.width), top: parseFloat(c.borderTopWidth), right: parseFloat(c.borderRightWidth) }; });
    expect(after.content).toBe('""');
    expect(after.w).toBeGreaterThanOrEqual(6);
    expect(after.top).toBeGreaterThan(0);
    expect(after.right).toBeGreaterThan(0);
    expect((await rows.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // the chevron is not part of the row's words
  expect(await rows.first().textContent()).not.toContain("›");
  await rows.first().click();
  await expect(page.getByRole("region", { name: "Check result" })).toBeVisible({ timeout: 30_000 });
  await expect(found).toHaveCount(0);
});
