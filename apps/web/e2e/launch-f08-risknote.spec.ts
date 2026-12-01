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
    await page.goto("/bets");
    await expect(row(page).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    // the rows carry no bet button; the detail does, and every button in it is followed directly by its note
    const d = await openFirst(page, "us");
    const buttons = await d.getByTestId("venue-button").count();
    expect(buttons).toBeGreaterThan(0);
    const paired = await d.locator('[data-testid="venue-button"] + [data-testid="risk-note"]').count();
    expect(paired).toBe(buttons);
    await expect(d.getByTestId("risk-note").first()).toHaveText("Bet only what you can afford to lose.");
    await expect(page.locator("article[data-testid=bet-card] [data-testid=venue-button]")).toHaveCount(0);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1);
  });
}
