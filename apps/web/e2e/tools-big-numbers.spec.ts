// Dec 30: a huge stake or a tiny price made a result wider than the phone, and the whole page slid sideways.
import { expect, test } from "@playwright/test";

for (const width of [320, 440])
  test(`calculators at ${width}px: a huge or tiny number never makes the page wider than the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tools");
    for (const tab of ["Payout", "Average return", "Fee", "Bet size", "Several bets"]) {
      await page.locator("main").getByText(tab, { exact: true }).first().click();
      const boxes = page.locator("main input:visible:not([type=radio]):not([type=checkbox])");
      for (let i = 0, n = await boxes.count(); i < n; i++)
        for (const v of ["999999999999", "0.0001", "10"]) {
          await boxes.nth(i).fill(v);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${tab}, box ${i + 1}: ${v}`).toBe(0);
        }
    }
  });
