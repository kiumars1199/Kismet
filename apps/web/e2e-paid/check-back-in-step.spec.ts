// Check a bet: Back and the page stay in step (Dec 27).
//  - Refresh on a result, then Back: the address said /check?find=nfl while the old result stayed on screen over an empty box.
//  - A double tap on a row added its address twice, so the first Back did nothing.
//  - Check with the box emptied took away a result that was on screen.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const device = (page: Page, name: string) => page.setExtraHTTPHeaders({ "x-e2e-device": `${name}-${Date.now()}` });

async function rows(page: Page, words: string) {
  await page.goto("/check");
  await page.getByLabel("Bet link or words").fill(words);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const list = page.getByTestId("check-hits").locator("li").filter({ hasText: "Polymarket" });
  await expect(list.first()).toBeVisible({ timeout: 30_000 });
  return list;
}

test("refresh on a result, then Back: the rows for the words in the address, not the old result", async ({ page }) => {
  await device(page, "back-refresh");
  const list = await rows(page, "colts");
  await list.first().locator("button").click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });   // the same bet and side again: free
  await page.goBack();
  await expect(page).toHaveURL(/\/check\?find=colts$/);
  await expect(page.getByTestId("chk-mult")).toHaveCount(0);
  await expect(page.getByLabel("Bet link or words")).toHaveValue("colts");
  await expect(page.getByTestId("check-hits").locator("li").first()).toBeVisible({ timeout: 30_000 });
  // and forward is the result again
  await page.goForward();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
});

test("a double tap on a row is one step: one Back returns to the rows", async ({ page }) => {
  await device(page, "back-double");
  const list = await rows(page, "colts");
  await list.first().locator("button").dblclick();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/check\?find=colts$/);
  await expect(page.getByTestId("chk-mult")).toHaveCount(0);
  await expect(page.getByTestId("check-hits").locator("li").first()).toBeVisible();
});

test("Check with the box emptied keeps the result on screen and puts the cursor in the box", async ({ page }) => {
  await device(page, "back-empty");
  const list = await rows(page, "colts");
  await list.first().locator("button").click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const box = page.getByLabel("Bet link or words");
  await box.fill("");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("chk-mult")).toBeVisible();
  await expect(page.getByText("Type a team or topic, or paste a Kalshi or Polymarket link.")).toHaveCount(0);
  await expect(box).toBeFocused();
});

test("with nothing on screen, Check with an empty box still says what to type", async ({ page }) => {
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Type a team or topic, or paste a Kalshi or Polymarket link.")).toBeVisible();
});
