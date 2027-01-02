// Dec 24: pick Monthly on Pricing, tap through to sign-up (or Stripe) and come back: the page had reset to Yearly, so the price in front of
// the visitor changed from $11.99 to $119.99. The pick is kept for the tab now; a new visit still opens on Yearly.
import { expect, test } from "@playwright/test";

test("phone: Monthly stays chosen after leaving Pricing and coming back", async ({ page, context }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  const monthly = page.getByRole("radio", { name: "Monthly" });
  await expect(page.getByRole("radio", { name: /Yearly/ })).toHaveAttribute("aria-checked", "true");
  await monthly.click();
  await expect(page.getByTestId("price-period-pro")).toHaveText("$11.99");
  await page.goto("/about");
  await page.goto("/pricing");   // a fresh load of the page in the same tab, as after Stripe's "back"
  await expect(monthly).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("price-period-pro")).toHaveText("$11.99");
  // another tab is a new visit: Yearly, as designed
  const other = await context.newPage();
  await other.goto("/pricing");
  await expect(other.getByRole("radio", { name: /Yearly/ })).toHaveAttribute("aria-checked", "true");
});
