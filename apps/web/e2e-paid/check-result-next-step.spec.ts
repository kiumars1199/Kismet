// The checked bet's next step, "How to bet this", was the last thing on the page (Dec 28, five-second review): after the answer came the
// price and stake boxes, the gap, the score and another bet, and nothing to do. It now sits right under the answer, on the first screen.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("How to bet this is right under the answer, on the first screen, above the price and stake boxes", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `nextstep-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_500);
  const how = page.getByRole("button", { name: "How to bet this" });
  const card = (await page.getByTestId("check-verdict-card").boundingBox())!;
  const btn = (await how.boundingBox())!;
  const boxes = (await page.getByTestId("check-price").boundingBox())!;
  expect(btn.y, "under the answer").toBeGreaterThanOrEqual(card.y + card.height);
  expect(btn.y - (card.y + card.height), "right under it").toBeLessThan(40);
  expect(btn.y + btn.height, "above the price and stake boxes").toBeLessThan(boxes.y);
  const scrollY = await page.evaluate(() => window.scrollY);
  expect(btn.y + btn.height, "on the first screen, clear of the tab bar").toBeLessThan(956 - 82);
  expect(scrollY).toBeLessThan(956);
  // opening it pushes the rest down and stays where it was tapped
  await how.click();
  await expect(page.getByTestId("howto")).toBeVisible();
  expect(Math.abs((await how.boundingBox())!.y - btn.y)).toBeLessThanOrEqual(2);
});
