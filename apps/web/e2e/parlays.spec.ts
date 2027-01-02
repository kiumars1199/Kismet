// Built parlays on Best bets (owner, Dec 1 2026): a payout range brings up to 3 parlays of 2–3 games that pay it,
// right after the top single bets, each leg one tap from its drawer, the math inside "Why this parlay?".
import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`2–3x: parlays that pay 2–3x show with the single bets at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?x0=2&x1=3&us=0");
    const section = page.getByRole("region", { name: "Parlays that pay 2–3x" });
    await expect(section).toBeVisible();
    const cards = section.getByTestId("parlay");
    expect(await cards.count()).toBeGreaterThan(0);
    expect(await cards.count()).toBeLessThanOrEqual(3);
    for (const c of await cards.all()) {
      const pays = Number((await c.locator("h3 + span").textContent())!.replace("x", ""));
      expect(pays).toBeGreaterThanOrEqual(2);
      expect(pays).toBeLessThan(3);
      expect(await c.locator("ol > li").count()).toBeGreaterThanOrEqual(2);
    }
    const first = cards.first();
    await first.getByText("Why this parlay?").click();
    await expect(first.getByText(/after fees\.$/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);   // no sideways scroll
    await page.screenshot({ path: `test-results/parlays-${width}.png`, fullPage: false });
  });
}

test("no payout range: no parlays section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("bets-list")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Parlays that pay/ })).toHaveCount(0);
});
