// Dec 29: with view A chosen, "+ Save this view" made view B, and Save after one more change wrote over A: its filters were gone.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 664 } });

const saveAs = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "+ Save this view" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
};

test("two views saved in a row: a later Save changes the second and leaves the first alone", async ({ page }) => {
  await page.goto("/markets?wp=0.7");
  await page.getByRole("button", { name: "Saved views and export" }).click();
  const bar = page.getByRole("toolbar", { name: "Saved views" }), view = (name: string) => bar.getByRole("button", { name, exact: true });
  await saveAs(page, "A");
  await expect(view("A")).toHaveAttribute("aria-pressed", "true");   // just saved, so it is the one on screen
  const pays = async (label: RegExp) => { await page.getByRole("button", { name: /^Pays/ }).first().click(); await page.getByRole("button", { name: label }).or(page.getByRole("menuitemradio", { name: label })).or(page.getByRole("option", { name: label })).last().click(); };
  await pays(/^Under 1\.5x/);
  await expect(page).toHaveURL(/x1=1\.5/);
  await saveAs(page, "B");
  await expect(view("B")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: /^Remove filter: Chance/ }).click();
  await expect(page).not.toHaveURL(/wp=/);
  await page.getByRole("button", { name: "Save changes to B" }).click();
  await expect(bar.getByRole("status")).toHaveText("Saved");
  await view("A").click();
  await expect(page).toHaveURL(/wp=0\.7/);
  await expect(page).not.toHaveURL(/x1=/);
  await view("B").click();
  await expect(page).toHaveURL(/x1=1\.5/);
  await expect(page).not.toHaveURL(/wp=/);
});
