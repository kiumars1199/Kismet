// Dec 30: when its data failed to load, "Live record so far" on a bet's page said "Loading…" for good.
import { expect, test } from "@playwright/test";

test("a bet's page: a live record that didn't load says so, and Try again brings it", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  let down = true;
  await page.route("**/api/backtest", (r) => (down ? r.abort() : r.continue()));
  await page.goto("/m/6674492");
  const line = page.getByTestId("why-live").first();
  const again = line.getByRole("button", { name: "Try again" });
  await expect(again).toBeAttached({ timeout: 20_000 });
  if (!(await again.isVisible())) await page.getByText("Why this bet?").first().click();
  await expect(line).not.toContainText("Loading…");
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const h = (await line.boundingBox())!.height;
  down = false;
  await again.click();
  await expect(line.getByTestId("live-record")).toBeVisible();
  expect(Math.abs((await line.boundingBox())!.height - h)).toBeLessThanOrEqual(24);   // at most a line more or less: the space was held
});
