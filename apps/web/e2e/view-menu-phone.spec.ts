// Dec 29: on a phone a saved view's menu ran on behind the tab bar: "Copy share link" and Delete could not be tapped, and scrolling to them closed the menu.
import { expect, test } from "@playwright/test";

for (const [width, height] of [[390, 664], [320, 568]] as const) {
  test(`every item of a saved view's menu can be tapped at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/markets?wp=0.8");
    await page.getByRole("button", { name: "Saved views and export" }).click();
    await page.getByRole("button", { name: "+ Save this view" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill("Mine");
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    const chip = page.getByRole("toolbar", { name: "Saved views" }).getByRole("button", { name: "Mine", exact: true });
    await chip.click();
    await page.getByRole("button", { name: "More actions for Mine" }).click();
    const items = page.getByRole("menuitem");
    await expect(items).toHaveCount(5);
    // what a finger at the middle of each item would hit
    await expect.poll(() => items.evaluateAll((all) => all.filter((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== el;
    }).map((el) => el.textContent))).toEqual([]);
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("menuitem", { name: "Tap again to delete" }).click();
    await expect(chip).toHaveCount(0);
  });
}
