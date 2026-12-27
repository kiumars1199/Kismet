// "Want a bigger payout? … Check this instead" under a result (Dec 27). Signed out or on Free, the result above is the day's one check, so
// the link always opened "Free includes 1 bet check a day, and you've used it". The card now says the check is the one above.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `bigger-free-${Date.now()}` } });

test("signed out: the suggestion has no link that can only hit the daily limit", async ({ page }) => {
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const card = page.getByTestId("check-bigger");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText("Check this instead")).toHaveCount(0);
  await expect(page.getByTestId("check-bigger-used")).toContainText("Today's free check is the one above.");
  const plans = card.getByRole("link", { name: "Unlimited with Pro" });
  expect((await plans.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await plans.click();
  await expect(page).toHaveURL(/\/pricing$/);
});
