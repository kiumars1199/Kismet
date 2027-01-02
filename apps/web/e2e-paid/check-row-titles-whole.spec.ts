// Search rows on Check a bet name the whole bet (Dec 28). At 150% zoom on a phone, or with larger text, a title was cut after two
// lines: "Chiefs to win by 10 or more points (vs…", without the other team.
import { expect, test } from "./fixtures";

const whole = async (page: import("@playwright/test").Page) => {
  const titles = page.getByTestId("check-hit-title");
  await expect(titles.first()).toBeVisible({ timeout: 30_000 });
  const cut = await titles.evaluateAll((els) => els.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent));
  expect(cut, "no title is cut").toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
};

test("293 px wide (150% zoom): every row shows its whole title", async ({ page }) => {
  await page.setViewportSize({ width: 293, height: 637 });
  await page.goto("/check?find=nfl");
  await whole(page);
});

test("440 px wide with larger text (24 px): every row shows its whole title", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check?find=nfl");
  await expect(page.getByTestId("check-hit-title").first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "24px"; });
  await whole(page);
});

test("440 px wide: rows are as before, and still at least 44 px tall", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check?find=nfl");
  await whole(page);
  for (const row of await page.getByTestId("check-hits").getByRole("button").all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});
