// Jan 2: signed out, "lakers" found one bet, a Kalshi one, which opens only after a sign-up (its row says so). The line above it still
// said "1 bet found. Tap it to check it.", and the tap went to the sign-up page. The line says what the tap does.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out, every row found is locked: the line says they open after a free sign-up, and the tap goes there", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `lock-${Date.now()}` });
  await page.goto("/check?find=lakers");
  const rows = page.getByTestId("check-hits").locator("a, button");
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const n = await rows.count();
  await expect(page.getByTestId("check-hit-signup")).toHaveCount(n);   // this search: every row is a locked one
  await expect(page.getByTestId("check-found")).toHaveText(n === 1 ? "1 bet found. It opens after a free sign-up." : `${n} bets found. They open after a free sign-up.`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await rows.first().click();
  await expect(page).toHaveURL(/\/signup\?/, { timeout: 30_000 });
});

test("signed out, rows that can be checked: the line is as before", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `lock2-${Date.now()}` });
  await page.goto("/check?find=nfl");
  await expect(page.getByTestId("check-hits").locator("a, button").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-found")).not.toContainText("sign-up");
});
