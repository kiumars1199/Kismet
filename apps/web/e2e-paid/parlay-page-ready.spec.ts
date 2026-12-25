// The plain /check/combo a signed-out visitor opens is ready-made (app/signed-out/check/combo). Adding bets writes them into the address in place:
// the page is not asked for again (that would be the other copy of it, and the bets would start over). A reload and a shared link still work.
import { expect, test } from "./fixtures";

test("signed out: add two bets on the ready-made page: both stay, scored, no second page load; a reload keeps them", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const first = await page.goto("/check/combo");
  expect(first!.headers()["cache-control"]).toContain("s-maxage");   // ready-made, not built for this visit
  await expect(page.getByRole("heading", { name: "Parlay checker" })).toBeVisible();
  const pages: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (u.pathname === "/check/combo") pages.push(u.search); });

  const box = page.getByTestId("combo-check").locator("input").first();
  const legs = page.getByTestId("combo-leg");
  const pick = async (words: string, n: number) => {
    await expect(async () => {
      if ((await legs.count()) >= n) return;
      await box.fill(words);
      await page.getByTestId("combo-hits").getByRole("button").first().click({ timeout: 5_000 });
      await expect(legs).toHaveCount(n, { timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  };
  await pick("chicago", 1);
  await pick("denver", 2);
  await expect(page).toHaveURL(/\/check\/combo\?legs=/);
  expect(pages).toEqual([]);
  // the address now carries the bets: that page is built for this visit, with room for them, and shows both
  const again = await page.reload();
  expect(again!.headers()["cache-control"] ?? "").not.toContain("s-maxage");
  await expect(legs).toHaveCount(2);
  expect(errors).toEqual([]);
});
