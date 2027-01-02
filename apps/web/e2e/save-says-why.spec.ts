// Dec 25: New alert and Edit bet turned their button grey without a word of what was missing.
import { expect, test } from "@playwright/test";

test("New alert says what is missing until it can be created", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/alerts");
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.getByRole("button", { name: "New alert" }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await dialog.getByText("A bet gets cheaper").click();
  const why = dialog.getByTestId("alert-why"), create = dialog.getByRole("button", { name: "Create alert" });
  await expect(why).toHaveText("Pick a bet first.");
  await expect(create).toBeDisabled();
  await dialog.getByLabel("Search bets").fill("texans");
  await dialog.locator("li button").first().click();
  await expect(create).toBeEnabled();
  await expect(why).toHaveCount(0);
  await dialog.getByLabel("Target price, as a percent").fill("");
  await expect(why).toHaveText("Enter a price to watch for.");
  await expect(create).toBeDisabled();
  const box = await create.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(956);
});
