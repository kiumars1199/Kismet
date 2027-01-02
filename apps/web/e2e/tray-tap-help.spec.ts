// "Against the price" in the parlay tray explained itself only under a mouse, so on a phone it said nothing (Dec 25).
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const SCAN_S = JSON.parse(readFileSync("test/fixtures/flags.json", "utf8")).meta.scanned_at as number;

test("the tray's 'Against the price' opens its explanation on a tap", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.clock.setFixedTime(SCAN_S * 1000);   // the test data's own day
  await page.goto("/combos");
  const adds = page.getByTestId("parlay-bet").getByRole("button", { name: /^Add/ });
  await adds.first().click();
  await adds.nth(1).click();
  await expect(page.getByTestId("parlay-leg")).toHaveCount(2);
  await page.goto("/markets");
  const tray = page.getByTestId("combo-tray");
  await tray.getByRole("button", { name: "Expand parlay" }).click();
  const i = tray.getByRole("button", { name: "What “Against the price” means" });
  await i.scrollIntoViewIfNeeded();
  expect((await i.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await i.click();
  await expect(page.getByTestId("tip").filter({ visible: true })).toContainText("The chance to win, against the parlay's price after fees.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
