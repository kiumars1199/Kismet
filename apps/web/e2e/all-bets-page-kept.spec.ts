// Dec 28: on All bets, page 3 loaded again (or opened from a link) showed page 1, with "pg=3" still in the address.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });
const pager = (page: Page) => page.getByRole("navigation", { name: "Pages" });
const ids = (page: Page) => page.locator("main [data-market-id]:visible").evaluateAll((all) => all.slice(0, 5).map((e) => (e as HTMLElement).dataset.marketId));

test("a page of All bets is still that page after a reload, and Next goes on from it", async ({ page }) => {
  await page.goto("/markets");
  await expect(pager(page)).toContainText("Page 1 of");
  const first = await ids(page);
  await pager(page).getByRole("button", { name: "Next" }).click();
  await expect(pager(page)).toContainText("Page 2 of");
  const second = await ids(page);
  expect(second).not.toEqual(first);
  await page.reload();
  await expect(pager(page)).toContainText("Page 2 of");
  expect(await ids(page)).toEqual(second);
  await pager(page).getByRole("button", { name: "Next" }).click();
  await expect(pager(page)).toContainText("Page 3 of");
});

test("a link to a page that is gone shows the first", async ({ page }) => {
  await page.goto("/markets?pg=99");
  await expect(pager(page)).toContainText("Page 1 of");
  expect((await ids(page)).length).toBeGreaterThan(0);
});
