// The plain /check a signed-out visitor opens is ready-made (app/signed-out/check). Tapping a search result changes the address in place:
// the bet's answer shows, the search box keeps its words, and the page is not asked for again (it is another copy of the page, so that would reset it).
import { expect, test } from "./fixtures";

test("signed out: search, tap a result: the answer shows, the words stay, no second page load; a reload keeps the bet", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const first = await page.goto("/check");
  expect(first!.headers()["cache-control"]).toContain("s-maxage");   // ready-made, not built for this visit
  const box = page.locator("#check-q");
  await expect(async () => { await box.fill("chicago"); await box.press("Enter"); await expect(page.locator("main button", { hasText: "Polymarket" }).first()).toBeVisible({ timeout: 5_000 }); }).toPass({ timeout: 60_000 });
  const pages: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (u.pathname === "/check") pages.push(u.search); });
  await page.locator("main button", { hasText: "Polymarket" }).first().click();
  await expect(page).toHaveURL(/\/check\?m=[^&]+&side=[01]$/);
  await expect(page.getByText("Our chance", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(box).toHaveValue("chicago");
  expect(pages).toEqual([]);
  await page.reload();
  await expect(page).toHaveURL(/\/check\?m=/);
});
