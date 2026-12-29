// Dec 29: "+N more in this event" on All bets opens exactly those N, and says so when they don't load.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });
const more = (page: Page) => page.getByRole("button", { name: /more in this event$/ }).first();

test("the number on the button is the number of bets it adds", async ({ page }) => {
  await page.goto("/markets?q=first&wp=0");
  await page.waitForLoadState("networkidle");
  const n = Number((await more(page).textContent())!.replace(/\D/g, ""));
  expect(n).toBeGreaterThan(0);
  const cards = page.locator("li.card-offscreen"), before = await cards.count();
  await more(page).click();
  await expect(page.getByRole("button", { name: "Show fewer" })).toBeVisible();
  expect(await cards.count()).toBe(before + n);
  await page.getByRole("button", { name: "Show fewer" }).click();
  await expect(cards).toHaveCount(before);
});

test("they don't load: the button says so, and a second tap gets them", async ({ page }) => {
  let down = true;
  await page.route("**/api/events/**", (r) => (down ? r.abort() : r.continue()));
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  await more(page).click();
  const again = page.getByRole("button", { name: "Couldn't load them. Tap to try again" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  down = false;
  await again.click();
  await expect(page.getByRole("button", { name: "Show fewer" })).toBeVisible();
});
