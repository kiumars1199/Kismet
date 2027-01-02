// Never just "no bets" (owner, Dec 1 2026): with no best bet for the filters, the closest games show under the note.
import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`sports at 2–3x with no best bet shows the games that pay 2–3x at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?c=sports&x0=2&x1=3&us=0");
    const section = page.getByTestId("closest");
    await expect(section).toBeVisible();
    await expect(section.getByRole("heading", { name: "Closest games for these filters" })).toBeVisible();
    expect(await section.locator("article").count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/closest-${width}.png` });
  });
}

test("weather at 2–3x: nothing pays that, so the nearest payouts show", async ({ page }) => {
  await page.goto("/?c=weather&x0=2&x1=3&us=0");
  await expect(page.getByTestId("closest").getByRole("heading", { name: "Closest to 2–3x" })).toBeVisible();
  await expect(page.getByText("Nothing pays exactly 2–3x right now.", { exact: false })).toBeVisible();
});
