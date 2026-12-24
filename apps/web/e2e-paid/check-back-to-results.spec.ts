// Check a bet (Dec 24): after a search, tapping a row opened the result in place of the page's address, so Back left Check a bet
// altogether. A wrong tap meant finding the page and searching again. Back now returns to the rows.
import { expect, test } from "./fixtures";

test("signed out at 440 px: Back from a result returns to the search rows, with the words still in the box", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/about");                                   // the page before Check a bet
  await page.goto("/check");
  const box = page.getByLabel("Bet link or words"), rows = page.getByTestId("check-hits").locator("li");
  await expect(async () => {
    await box.fill("colts");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(rows.first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  const count = await rows.count();
  const first = (await rows.first().innerText()).trim();

  // opening a result is still in place: no page is asked for
  const asked: string[] = [];
  page.on("request", (r) => { if (r.isNavigationRequest()) asked.push(r.url()); });
  await rows.filter({ hasText: "Polymarket" }).first().getByRole("button").click();
  await expect(page).toHaveURL(/\/check\?m=\d+&side=[01]$/);
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  expect(asked).toEqual([]);

  await page.goBack();
  await expect(page).toHaveURL(/\/check\?find=colts$/);       // the searched words are in the address, so a refresh keeps them too
  await expect(rows).toHaveCount(count);
  expect((await rows.first().innerText()).trim()).toBe(first);
  await expect(box).toHaveValue("colts");
  await expect(page.getByTestId("chk-score")).toHaveCount(0);

  await page.goBack();                                         // and Back once more still leaves, to where they came from
  await expect(page).toHaveURL(/\/about$/);
});

test("a bet opened by its own link (from a card): Back goes to the page before, as it did", async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/about");
  await page.goto("/check?m=6417673&side=0");
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/about$/);
});
