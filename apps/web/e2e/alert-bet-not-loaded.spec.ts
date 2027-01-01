// Dec 25: "Alert me" on a bet that didn't load opened a form asking for a price, with no word of which bet or that anything had failed.
import { expect, test } from "@playwright/test";

test("the form says the bet didn't load, and Try again brings its name and price", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  let down = true;
  await page.route("**/api/markets/6417673", (r) => (down ? r.fulfill({ status: 503, json: { error: "busy" } }) : r.continue()));
  await page.goto("/alerts?market=6417673&side=0");
  const dialog = page.getByRole("dialog"), line = dialog.getByText("That bet didn't load.");
  await expect(line).toBeVisible({ timeout: 30_000 });
  down = false;
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(line).toHaveCount(0);
  await expect(dialog.getByText("Colts to beat Texans")).toBeVisible();
  await expect(dialog.getByLabel("Target price, as a percent")).not.toHaveValue("");
  await dialog.getByRole("button", { name: "Create alert" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Colts to beat Texans" })).toBeVisible();
});

// Dec 31: a bet that had closed said "didn't load. Try again", which could never work, with Yes and No of nothing under it.
test("a bet that has closed says so, and another can be picked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/alerts?market=nothing-like-this&side=0");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("That bet isn't open any more. Search for another one above.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(dialog.getByRole("radio", { name: "Yes", exact: true })).toHaveCount(0);
  await expect(dialog.getByText("Pick a bet first.")).toBeVisible();
});
