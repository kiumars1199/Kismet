// Dec 30: a phone held sideways (956 x 440) is as wide as a tablet, so it got the desktop's drop-downs with no room under them.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 956, height: 440 }, hasTouch: true });
const inside = async (page: import("@playwright/test").Page, el: import("@playwright/test").Locator) => {
  await expect(el).toBeVisible();
  const box = (await el.boundingBox())!;
  expect(box.y, "top").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "bottom").toBeLessThanOrEqual(page.viewportSize()!.height + 1);
};

test("All bets: the Topic list is on the screen, and its Done can be reached", async ({ page }) => {
  await page.goto("/markets");
  await page.getByRole("button", { name: "Topic", exact: true }).click();
  const list = page.getByRole("dialog", { name: "Topic" });
  await inside(page, list);
  const done = list.getByRole("button", { name: "Done" });
  await done.scrollIntoViewIfNeeded();
  await inside(page, done);
  await done.click();
  await expect(list).toBeHidden();
});

test("the Menu shows its last link without scrolling", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await inside(page, page.getByTestId("account-menu").getByRole("link", { name: "Account" }));
  await inside(page, page.getByTestId("account-menu").getByRole("link", { name: "Results" }));
});

test("Today: More brings its topics into view", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("chip-more").click();
  const first = page.getByTestId("sport-more").getByRole("button").first(), bar = page.locator("[data-tab-bar]");
  await expect.poll(async () => { const a = await first.boundingBox(), b = await bar.boundingBox(); return !!a && !!b && a.y >= 0 && a.y + a.height <= b.y; }).toBe(true);
});
