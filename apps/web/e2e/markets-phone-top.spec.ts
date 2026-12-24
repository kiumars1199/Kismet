// All markets on a phone (Dec 24): the first screen has a search box and a bet, not five rows of buttons.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

test("the search box and the first bet are on the first screen; saved views and export are one tap away", async ({ page }) => {
  await page.goto("/markets");
  const first = page.getByTestId("check-link").locator("visible=true").first();
  await expect(first).toBeVisible();
  expect((await first.boundingBox())!.y).toBeLessThan(820);   // the whole first card, down to its buttons, above the tab bar (with the "prices are old" notice the sample data always has)
  await expect(page.getByRole("button", { name: "Ranked bets only" })).toBeHidden();
  await expect(page.getByRole("button", { name: /Export CSV/ })).toBeHidden();
  await page.getByTestId("markets-tools").click();
  await expect(page.getByRole("button", { name: "Ranked bets only" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Export CSV/ })).toBeVisible();
});

test("typing searches the list; the box follows Clear search and Back", async ({ page }) => {
  await page.goto("/settings");
  await page.goto("/markets");
  const box = page.getByTestId("markets-search");
  const all = await page.getByTestId("markets-count-line").innerText();
  await expect(async () => { await box.fill("denmark"); await expect(page).toHaveURL(/q=denmark/, { timeout: 1500 }); }).toPass();
  await expect(page.getByTestId("markets-count-line")).not.toHaveText(all);
  await box.pressSequentially(" norway");
  await expect(page).toHaveURL(/q=denmark(\+|%20)norway/);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(box).toHaveValue("");
  await expect(page).not.toHaveURL(/q=/);
  await page.goBack();
  await expect(box).toHaveValue("denmark norway");
  await page.goBack();   // every letter was one entry, not seven
  await expect(page).toHaveURL(/\/markets$/);
  await expect(box).toHaveValue("");
});

test("from 768 px nothing changed: no extra box, chips and export in place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/markets");
  await expect(page.getByRole("button", { name: "Ranked bets only" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Export CSV/ })).toBeVisible();
  await expect(page.getByTestId("markets-search")).toBeHidden();
  await expect(page.getByTestId("markets-tools")).toBeHidden();
});
