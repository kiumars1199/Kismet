// Dec 28: "New alert" has a search box for the bet. The keyboard's Search key saved the alert it sits in: "Closing soon" with no bet picked
// watches every saved bet, so a typed team and one tap made an alert nobody asked for.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("Search on the keyboard finds a bet and does not save the alert", async ({ page }) => {
  await page.goto("/alerts");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New alert" }).tap();
  const win = page.getByRole("dialog", { name: "New alert" });
  await win.getByText("A bet closes soon").tap();
  const box = win.getByLabel("Search bets");
  await box.fill("texans");
  await box.press("Enter");
  await expect(win.getByRole("button", { name: /texans/i }).first()).toBeVisible();
  await expect(win).toBeVisible();
  await win.getByRole("button", { name: /texans/i }).first().tap();
  await expect(win.getByRole("button", { name: /create/i })).toBeEnabled();
});
