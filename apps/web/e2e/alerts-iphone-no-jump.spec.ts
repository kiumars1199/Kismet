// Jan 1 2027: on an iPhone in Safari the "Alerts on this device" card grew by 60 px a second after the page showed (the Home Screen steps), and every
// alert switch under it moved down, under a finger already on its way.
import { expect, test } from "@playwright/test";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
});

test("Alerts on an iPhone: the card is as tall from the first frame as with the Home Screen steps, so the switches never move", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { PushManager?: unknown }).PushManager;   // Safari has it only from the Home Screen icon
    const seen: number[] = ((window as { heights?: number[] }).heights = []);
    const look = () => {
      const h = Math.round(document.querySelector('[data-testid="push-toggle"]')?.getBoundingClientRect().height ?? 0);
      if (h && seen.at(-1) !== h) seen.push(h);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto("/alerts");
  const card = page.getByTestId("push-toggle");
  await expect(card.getByText("Tap Add to Home Screen, then Add.")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const heights = await page.evaluate(() => (window as { heights?: number[] }).heights!);
  expect(heights, "every height the card had, in order").toHaveLength(1);
});
