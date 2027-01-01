// Pricing with a keyboard (accessibility read, Jan 1): Tab stopped on both "Monthly" and "Yearly". A group of radio buttons is one
// stop, on the chosen one, and the arrow keys move between them.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Monthly / Yearly is one Tab stop, on the chosen one; arrows still switch", async ({ page }) => {
  await page.goto("/pricing");
  const monthly = page.getByTestId("period-monthly"), yearly = page.getByRole("radio", { name: /Yearly/ });
  await expect(page.getByTestId("start-trial-pro").first()).toBeVisible({ timeout: 30_000 });
  await expect(yearly).toHaveAttribute("tabindex", "0", { timeout: 15_000 });
  await expect(monthly).toHaveAttribute("tabindex", "-1");
  await yearly.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(monthly).toBeFocused();
  await expect(monthly).toHaveAttribute("aria-checked", "true");
  await expect(monthly).toHaveAttribute("tabindex", "0");
  await expect(yearly).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("Tab");   // on to the page, not to the other period
  expect(await page.evaluate(() => document.activeElement?.getAttribute("role"))).not.toBe("radio");
});
