// Dec 24: the "i" by a bet's return, and "Lower confidence", explained themselves only under a mouse: on a phone a tap did nothing.
import { expect, test } from "@playwright/test";
import { detail, openMore, openRow, row } from "./ice";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("a tap on the i says what the return means; a tap elsewhere closes it, and the bet stays open", async ({ page }) => {
  await page.goto("/");
  const d = await openRow(page, row(page).first());
  await openMore(d);
  const i = d.getByRole("button", { name: "What this means" });
  await i.scrollIntoViewIfNeeded();
  await i.tap();
  const tip = d.getByTestId("tip").filter({ visible: true });
  await expect(tip).toContainText("Any single bet can lose.");
  const b = (await tip.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(440);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(956);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await i.tap();
  await expect(tip).toHaveCount(0);
  await i.tap();
  await expect(tip).toHaveCount(1);
  await i.press("Escape");   // closes the explanation, not the bet
  await expect(tip).toHaveCount(0);
  await expect(detail(page)).toBeVisible();
  // Escape in the same moment it opens, before the page has been told it did
  await i.evaluate((b) => {
    ((b as HTMLButtonElement).popoverTargetElement as HTMLElement).showPopover();
    b.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await expect(tip).toHaveCount(0);
  await expect(detail(page)).toBeVisible();
});
