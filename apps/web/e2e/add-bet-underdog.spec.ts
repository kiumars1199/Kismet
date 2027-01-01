// Dec 31: "ravens" in Add a bet listed only "Bengals to beat Ravens": a bet on the Ravens could not be logged.
import { expect, test } from "@playwright/test";

test("the team typed in Add a bet is a bet offered, favorite or not", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a bet" }).first().click();
  const dialog = page.getByRole("dialog");
  for (const outcome of ["Texans", "Colts"]) {
    await dialog.getByRole("textbox").or(dialog.getByRole("searchbox")).first().fill(outcome);
    await expect(dialog.getByRole("listitem").filter({ hasText: `${outcome} to beat` })).toBeVisible();   // the likelier side alone was listed
  }
});
