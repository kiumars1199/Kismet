// Dec 29: a window that asks for one thing starts in that box. The browser puts the cursor on the first thing in a window it opens: the emoji box for a
// new view's name, the Close button for the others. At phone size the Name box also ran off the right edge of its window.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 664 } });

test("Save this view: typing goes into Name, and the box fits its window", async ({ page }) => {
  await page.goto("/markets?wp=0.8");
  await page.getByRole("button", { name: "Saved views and export" }).click();
  await page.getByRole("button", { name: "+ Save this view" }).click();
  const box = page.getByRole("dialog"), name = box.getByLabel("Name");
  await expect(name).toBeFocused();
  expect(await box.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("Mine");
  await expect(name).toHaveValue("Mine");
  await expect(box.getByLabel("Emoji")).toHaveValue("");
});

test("Add a bet starts in its search, Rename dashboard in the name", async ({ page }) => {
  await page.goto("/bets");
  await page.getByRole("button", { name: /add a bet/i }).first().click();
  await expect(page.getByLabel("Find the bet you placed")).toBeFocused();
  await page.goto("/dashboards");
  await page.getByRole("button", { name: "Create my first dashboard" }).click();
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("dialog").getByLabel("Name")).toBeFocused();
});
