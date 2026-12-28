// Dec 28: a search that only Kalshi bets match said "1 bet matches", then "0 rows exported", and saved a file with nothing in it.
import { expect, test } from "@playwright/test";

test("a search only Kalshi has: the export says so and saves no file", async ({ page }) => {
  let files = 0;
  page.on("download", () => { files++; });
  await page.goto("/markets?q=clippers");
  await expect(page.getByTestId("markets-count-line")).toContainText("1 bet matches");
  await page.getByRole("button", { name: "Export CSV" }).click();
  await expect(page.getByText("Kalshi bets can't be exported.")).toBeVisible();
  await page.waitForTimeout(500);
  expect(files).toBe(0);
});

test("a search both have: the file is saved, and the line says what isn't in it", async ({ page }) => {
  await page.goto("/markets?q=russia+ukraine");
  await expect(page.getByTestId("markets-count-line")).toContainText("2 bets match");
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await file).suggestedFilename()).toMatch(/^kismet-.*\.csv$/);
  await expect(page.getByText("1 row exported, without the Kalshi bets")).toBeVisible();
});
