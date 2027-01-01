// "Want a bigger payout? … Check this instead" under a result (Dec 27). Signed out or on Free, the result above is the day's one check, so
// the link always opened "Free includes 1 bet check a day, and you've used it". The card now says the check is the one above.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `bigger-free-${Date.now()}` } });

test("signed out: the suggestion has no link that can only hit the daily limit", async ({ page }) => {
  await page.goto("/check?m=7090655&side=1");   // a weather bet: the test data's only related bigger payouts are weather ones (Jan 1)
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

// Jan 1, first-time visitor review: under an NFL check the card offered "Paris high exactly 17°C". Only a related bet is suggested
// (same game, same sport, or another sport for a sports bet); with none, there is no card.
test("an NFL check is not offered a weather bet", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `bigger-nfl-${Date.now()}` });
  const answer = page.waitForResponse((r) => r.url().includes("/api/check/bigger"), { timeout: 60_000 });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const bigger = (await (await answer).json()).bigger as { question: string } | null;
  if (bigger) expect(bigger.question).not.toMatch(/°C|high (exactly|not)/);
  else await expect(page.getByTestId("check-bigger")).toHaveCount(0);
});
