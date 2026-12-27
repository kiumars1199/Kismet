// The pricing X (Dec 24): it always went home, so a visitor who opened Pricing from a bet they were checking lost that bet.
// It now returns to the page they came from; opened directly, it still goes home.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("from a checked bet: Pricing, then X, is back on that bet with its result", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `px-a-${Date.now()}` });
  await page.goto("/check");
  await page.getByLabel("Bet link or words").fill("colts");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByTestId("check-hits").locator("li").filter({ hasText: "Polymarket" }).first().locator("button").click();
  await expect(page.getByTestId("chk-mult")).toBeVisible();
  const bet = page.url();
  // the one in the "Free plan: …" line under the box. The "Want a bigger payout?" card has a link of the same name once the day's
  // check is used (#866), and it arrives a moment later, so the bare name matched one link or two depending on timing.
  await page.getByTestId("check-free-line").getByRole("link", { name: "Unlimited with Pro" }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  await page.getByRole("link", { name: "Close" }).click();
  await expect(page).toHaveURL(bet);
  await expect(page.getByTestId("chk-mult")).toBeVisible();
  // the X went back, it did not add a page: Forward is Pricing again
  await page.goForward();
  await expect(page).toHaveURL(/\/pricing$/);
});

test("opened directly: X goes home, as before", async ({ page }) => {
  await page.goto("/pricing");
  const x = page.getByRole("link", { name: "Close" });
  await expect(x).toHaveAttribute("href", "/");
  await x.click();
  await expect(page).toHaveURL(/\/$/);
});

test("from About by the bottom bar: X returns to About", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("link", { name: "Pricing", exact: true }).last().click();
  await expect(page).toHaveURL(/\/pricing$/);
  await page.getByRole("link", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/about$/);
});
