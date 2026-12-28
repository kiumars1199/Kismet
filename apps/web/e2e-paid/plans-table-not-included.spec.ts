// The compare-plans table marked "not in this plan" with a bare dash (Dec 28, accessibility review): read aloud, the Parlay builder row
// was "dash, dash, Yes". Each such cell now says "Not included"; it looks the same.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a dash in the plans table is read as Not included, and still shows as a dash", async ({ page }) => {
  await page.goto("/pricing");
  const row = page.getByRole("row", { name: /Parlay builder/ });
  await expect(row).toHaveCount(1);
  const cells = row.getByRole("cell");
  const names = await cells.evaluateAll((tds) => tds.map((td) => td.textContent));
  expect(names.filter((t) => t === "—Not included").length, "the plans without it").toBeGreaterThanOrEqual(1);
  expect(names.some((t) => t === "—"), "no bare dash left").toBe(false);
  const dash = row.locator("td span[aria-hidden]").first();
  await expect(dash).toHaveText("—");
  await expect(dash).toBeVisible();
  const said = row.locator("td .sr-only").first();
  expect((await said.boundingBox())!.width, "the words take no room").toBeLessThanOrEqual(1);
  // nowhere in the table is a dash left without its words
  expect(await page.locator("table td").evaluateAll((tds) => tds.filter((td) => td.textContent?.trim() === "—").length)).toBe(0);
});
