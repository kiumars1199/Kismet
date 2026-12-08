// F8: "Bet only what you can afford to lose." sits under every bet button (v2: the button lives in the bet detail; counts match), at 390 px and
// 1440 px, with no horizontal scroll and CLS < 0.1 on the page's run.
import { expect, test } from "@playwright/test";
import { openFirst, row } from "./ice";

for (const [name, size] of [["390", { width: 390, height: 844 }], ["1440", { width: 1440, height: 900 }]] as const) {
  test(`/bets: a risk note next to every bet button at ${name} px, CLS < 0.1`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
          if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/");
    await expect(row(page).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    // step 7: a row is the simple card (bet button, then its risk note, as on the Kalshi card); in the detail every button is followed directly by its note
    const cardButtons = await page.locator("article[data-testid=bet-card] [data-testid=venue-button]").count();
    expect(cardButtons).toBeGreaterThan(0);
    await expect(page.locator("article[data-testid=bet-card]").first().getByTestId("risk-note")).toHaveText("Bet only what you can afford to lose.");
    for (const c of await page.locator("article[data-testid=bet-card]:has([data-testid=venue-button])").all()) await expect(c.getByTestId("risk-note")).toHaveCount(1);
    const d = await openFirst(page, "us");
    const buttons = await d.getByTestId("venue-button").count();
    expect(buttons).toBeGreaterThan(0);
    const paired = await d.locator('[data-testid="venue-button"] + [data-testid="risk-note"]').count();
    expect(paired).toBe(buttons);
    await expect(d.getByTestId("risk-note").first()).toHaveText("Bet only what you can afford to lose.");

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1);
  });
}
