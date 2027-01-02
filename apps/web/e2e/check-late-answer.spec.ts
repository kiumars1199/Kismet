// Dec 28: on a weak signal, a bet tapped in Check a bet, Back, another bet tapped: the first one's late answer was drawn over the second's result
// (its address still named the second), or over the list of bets found.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });
const rows = (page: Page) => page.locator("main li a:visible, main li button:visible").filter({ hasText: "Polymarket" });

async function openSlowThenBack(page: Page) {
  let n = 0, answer = () => {};
  const held = new Promise<void>((r) => { answer = r; });
  await page.route("**/api/check", async (route) => { if (n++ === 0) await held; await route.continue(); });
  await page.goto("/check?find=norway");
  await expect(rows(page).nth(2)).toBeVisible();
  await rows(page).nth(0).click();
  await expect(page).toHaveURL(/[?&]m=/);
  await page.goBack();
  await expect(page).toHaveURL(/find=norway/);
  await expect(rows(page).nth(2)).toBeVisible();
  const late = async () => { const got = page.waitForResponse("**/api/check"); answer(); await got; await page.waitForTimeout(700); };
  return late;
}

test("a bet left before its answer came does not land on the list", async ({ page }) => {
  const late = await openSlowThenBack(page);
  await expect(page.getByText("Looking it up…")).toHaveCount(0);
  await late();
  await expect(rows(page).nth(2)).toBeVisible();
  await expect(page.getByText("OUR CHANCE")).toHaveCount(0);
});

test("nor over the bet opened after it", async ({ page }) => {
  const late = await openSlowThenBack(page);
  await rows(page).nth(2).click();
  await expect(page.locator("main")).toContainText(/our chance/i);
  const before = await page.locator("main").innerText();
  await late();
  expect(await page.locator("main").innerText()).toBe(before);
});
