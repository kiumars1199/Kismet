// Dec 30: on a phone these were 16 to 40 px tall, under the 44 a thumb needs.
import { expect, test, type Locator } from "@playwright/test";

const thumb = async (l: Locator, name: string) => {
  await l.scrollIntoViewIfNeeded();
  const r = (await l.boundingBox())!;
  expect(r.height, `${name} height`).toBeGreaterThanOrEqual(44);
  expect(r.width, `${name} width`).toBeGreaterThanOrEqual(44);
};

test.beforeEach(({ page }) => page.setViewportSize({ width: 440, height: 956 }));

test("a dashboard's links and an alert list's 'Mark all read' are thumb-sized", async ({ page }) => {
  await page.goto("/dashboards");
  await page.getByRole("button", { name: /Create my first dashboard|New dashboard/ }).first().click();
  await page.waitForURL(/\/dashboards\/.+/);
  await thumb(page.locator("main").getByRole("link", { name: "Dashboards", exact: true }), "back link");
  const full = page.getByRole("link", { name: "Open full view" });
  await expect(full.first()).toBeVisible();
  for (const l of await full.all()) await thumb(l, "Open full view");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/dash.png` });
  await page.goto("/alerts");
  await page.getByRole("tab", { name: /^Inbox/ }).click();
  await thumb(page.getByRole("button", { name: "Mark all read" }), "Mark all read");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/inbox.png` });
});

test("the box that names a saved view has thumb-sized buttons", async ({ page }) => {
  await page.goto("/markets?wp=0.8");
  await page.getByRole("button", { name: "Saved views and export" }).click();
  await page.getByRole("button", { name: "+ Save this view" }).click();
  const box = page.getByRole("dialog", { name: "Save this view" });
  await thumb(box.getByRole("button", { name: "Cancel" }), "Cancel");
  await thumb(box.getByRole("button", { name: "Save", exact: true }), "Save");
});
