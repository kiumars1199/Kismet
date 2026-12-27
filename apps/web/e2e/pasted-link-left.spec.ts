// Dec 28: paste a Kalshi link, then open another page before its answer came (a weak signal): seconds later the app pulled you to that bet.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });
const LINK = "https://kalshi.com/markets/kxnflgame/game/kxnflgame-26dec28kcden";
const HIT = { id: "k:KXTEST", side_index: 0, question: "Kansas City to win", outcome: "Yes" };

async function held(page: Page, url: string | RegExp, json: unknown) {
  let answer = () => {};
  const wait = new Promise<void>((r) => { answer = r; });
  await page.route(url, async (route) => { await wait; await route.fulfill({ json }); });
  return async () => { const got = page.waitForResponse(url); answer(); await got; await page.waitForTimeout(700); };
}
const open = async (page: Page, name: string, at: RegExp) => { await page.getByRole("navigation").getByRole("link", { name }).last().click(); await expect(page).toHaveURL(at); };

for (const stays of [true, false]) test(`the header's search box: ${stays ? "still there, the bet opens" : "another page opened, it stays"}`, async ({ page }) => {
  const late = await held(page, /\/api\/check\/search\?/, { markets: [HIT] });
  await page.goto("/results");
  const box = page.getByRole("combobox").first();
  await box.fill(LINK);
  const asked = page.waitForRequest(/\/api\/check\/search\?/);
  await box.press("Enter");
  await asked;
  if (!stays) await page.getByRole("button", { name: "Cancel" }).click();
  if (!stays) await open(page, "Parlay", /\/combos/);
  await late();
  if (stays) await expect(page).toHaveURL(/\/m\/k/); else await expect(page).toHaveURL(/\/combos/);
  await expect(page.getByText("Finding that bet…")).toHaveCount(0);
});

for (const stays of [true, false]) test(`Check a bet: ${stays ? "still there, the bet opens" : "another page opened, it stays"}`, async ({ page }) => {
  const late = await held(page, /\/api\/check$/, { hits: [HIT] });
  await page.goto("/check");
  const asked = page.waitForRequest(/\/api\/check$/);
  await page.locator("main input:visible").first().fill(LINK);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await asked;
  if (!stays) await open(page, "Parlay", /\/combos/);
  await late();
  if (stays) await expect(page).toHaveURL(/\/m\/k/); else await expect(page).toHaveURL(/\/combos/);
});

test("the header's search box: Cancel pressed, it stays", async ({ page }) => {
  const late = await held(page, /\/api\/check\/search\?/, { markets: [HIT] });
  await page.goto("/results");
  const box = page.getByRole("combobox").first();
  await box.fill(LINK);
  const asked = page.waitForRequest(/\/api\/check\/search\?/);
  await box.press("Enter");
  await asked;
  await page.getByRole("button", { name: "Cancel" }).click();
  await late();
  await expect(page).toHaveURL(/\/results$/);
});
