// Picking a search row in Check a bet removes the row, and focus fell back to the top of the page (Dec 28, accessibility review): with
// a keyboard or a screen reader the way to the answer led through the header, the box, Check and the Pro link again.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Enter on a search row: focus is on the result, and the next Tab is inside it", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `focus-a-${Date.now()}` });
  await page.goto("/check?find=nfl");
  const row = page.getByTestId("check-hits").getByRole("button").first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.focus();
  await page.keyboard.press("Enter");
  const result = page.getByRole("region", { name: "Check result" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("[data-check-answer]")), "Tab goes on inside the result").toBe(true);

  // the day's free check is used: picking another row puts focus on the card that says so
  await page.goto("/check?find=nfl");
  const other = page.getByTestId("check-hits").getByRole("button").nth(1);
  await expect(other).toBeVisible({ timeout: 30_000 });
  await other.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("check-upgrade")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-upgrade")).toBeFocused();
});

test("a page opened on a result leaves focus alone; a tap (not a keyboard) shows no ring around the result", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `focus-b-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  const result = page.getByRole("region", { name: "Check result" });
  await expect(result).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await expect(result).not.toBeFocused();

  await page.goto("/check?find=nfl");
  const row = page.getByTestId("check-hits").getByRole("button").first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result).toBeFocused();
  expect(await result.evaluate((el) => el.matches(":focus-visible")), "no ring after a tap").toBe(false);
});
