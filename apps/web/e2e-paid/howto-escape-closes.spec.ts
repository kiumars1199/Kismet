// "How to bet this" on a Check a bet result (Dec 28, accessibility review): Escape did nothing, and "Close" (inside the panel) took
// focus away with it, to the top of the page. Both now close it and put focus back on the button that opened it.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Escape and Close both shut the panel and return focus to How to bet this", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `howto-esc-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const toggle = page.getByRole("button", { name: "How to bet this" });
  const panel = page.getByTestId("howto");

  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();
  await page.keyboard.press("Tab");   // somewhere inside the panel
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
  await expect(toggle).toBeFocused();

  // closed: Escape is left to the page
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("chk-mult")).toBeVisible();
});
