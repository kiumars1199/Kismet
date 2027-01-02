// Dec 24: a link to a bet on Kismet, pasted into either checker, is that bet.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const LINK = "https://kismetodds.com/m/6654461?side=1";   // Singapore vs. Brazil: O/U 4.5, Under
test.beforeEach(async ({ page }) => { await page.context().setExtraHTTPHeaders({ "x-e2e-device": `k-${Date.now()}-${Math.random().toString(36).slice(2)}` }); });

test("Check a bet: the shared side is checked", async ({ page }) => {
  await page.goto("/check");
  await page.getByLabel("Bet link or words").fill(LINK);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("check-verdict-card").getByRole("heading")).toHaveText("Singapore vs Brazil: 4 or fewer goals", { timeout: 30_000 });
});

test("Parlay checker: a paste adds it and empties the box; the same link again is refused", async ({ page }) => {
  await page.goto("/check/combo");
  const box = page.getByLabel("Add a bet by link or words");
  const paste = () => box.evaluate((el, text) => { const d = new DataTransfer(); d.setData("text", text); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, LINK);
  await expect(page.locator("[data-combo-pending]")).toHaveCount(0, { timeout: 30_000 });
  await paste();
  await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId("combo-leg")).toContainText("4 or fewer goals");
  await expect(box).toHaveValue("");
  await paste();
  await expect(page.getByText("That bet is already in your parlay.")).toBeVisible();
  await expect(page.getByTestId("combo-leg")).toHaveCount(1);
});
