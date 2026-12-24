// Dec 24: a request that never answered left grey boxes for ever. A stalled one is asked again after 6 s; if nothing answers in 25 s the page says so.
import { expect, test } from "@playwright/test";
import { detail, row } from "./ice";

test("a bet whose first request stalls still opens, from the second one", async ({ page }) => {
  let asked = 0;
  await page.route(/\/api\/markets\/[^/?]+\?detail=1/, async (r) => { if (++asked > 1) await r.continue(); });   // the first never answers
  await page.goto("/");
  await row(page).first().locator("h3 a").click();
  await expect(detail(page).getByLabel("Loading market")).toBeVisible();
  await expect(detail(page).getByTestId("ice-hero")).toBeVisible({ timeout: 15_000 });
  expect(asked).toBe(2);
});

test("a bet that never answers: the page says so, and Try again works", async ({ page }) => {
  test.setTimeout(90_000);
  let dead = true;
  await page.route(/\/api\/markets\/[^/?]+\?detail=1/, async (r) => { if (!dead) await r.continue(); });
  await page.goto("/");
  await row(page).first().locator("h3 a").click();
  await expect(detail(page).getByText("Couldn't load this bet.")).toBeVisible({ timeout: 40_000 });
  dead = false;
  await detail(page).getByRole("button", { name: "Try again" }).click();
  await expect(detail(page).getByTestId("ice-hero")).toBeVisible({ timeout: 15_000 });
});
