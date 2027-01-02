// Keyboard and screen reader basics (Dec 27).
//  - Pricing's Monthly / Yearly switch is a group of radio buttons, and arrow keys did nothing in it.
//  - Check a bet said "Looking it up…" to a screen reader and then nothing when the result arrived.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Pricing: arrow keys switch between Monthly and Yearly, and the focus goes with the choice", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  const monthly = page.getByRole("radio", { name: "Monthly" });
  const yearly = page.getByRole("radio", { name: /Yearly/ });
  await expect(yearly).toHaveAttribute("aria-checked", "true");   // the page opens on Yearly
  await yearly.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(monthly).toHaveAttribute("aria-checked", "true");
  await expect(monthly).toBeFocused();
  await expect(page.locator("[data-period]").first()).toHaveAttribute("data-period", "monthly");
  await page.keyboard.press("ArrowRight");
  await expect(yearly).toHaveAttribute("aria-checked", "true");
  await expect(yearly).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(monthly).toHaveAttribute("aria-checked", "true");
  // other keys are left alone: Tab still leaves the group
  await page.keyboard.press("Tab");
  await expect(monthly).not.toBeFocused();
  await expect(monthly).toHaveAttribute("aria-checked", "true");
});

test("Check a bet: the result's arrival is read out, and so is the daily limit", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `reader-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const live = page.getByRole("main").locator('[role="status"][aria-live="polite"]').filter({ has: page.getByTestId("check-answer-said") });
  await expect(live).toHaveText("The result is below.");
  await page.goto("/check?m=6417673&side=0");   // the other side: a second check
  await expect(page.getByTestId("check-upgrade")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-answer-said")).toHaveText("You've used today's free check. Details are below.");
});
