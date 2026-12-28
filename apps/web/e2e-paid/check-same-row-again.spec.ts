// A dead tap (Dec 28): with a bet's address already open (its result on screen, or its lookup failed), new words typed and that same bet's
// row tapped did nothing at all. The address did not change, so no lookup started. The row now looks the bet up again.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a result is open, the same bet is searched and tapped again: its result comes back", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `same-row-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  const card = page.getByTestId("check-verdict-card");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Bet link or words").fill("nfl");
  await page.getByRole("button", { name: "Check", exact: true }).click();   // with a result open, the rows come on Check
  const row = page.getByTestId("check-hits").getByRole("button").filter({ hasText: "Texans to beat Colts" });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(card).toHaveCount(0);
  let lookups = 0;
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/check") lookups++; });
  await row.dblclick();   // a double tap is still one lookup
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("Your bet: Texans");
  expect(lookups).toBe(1);
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/);
  // the same bet and side again is free: no limit card
  await expect(page.getByText(/used today's free check|You've used/i)).toHaveCount(0);
});

test("its lookup failed, the same bet is searched and tapped again: it is looked up", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `same-row-fail-${Date.now()}` });
  await page.route("**/api/check", (r) => r.abort());
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("check-problem")).toBeVisible({ timeout: 30_000 });
  await page.unroute("**/api/check");
  await page.getByLabel("Bet link or words").fill("nfl");
  const row = page.getByTestId("check-hits").getByRole("button").filter({ hasText: "Texans to beat Colts" });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  await expect(page.getByTestId("check-verdict-card")).toBeVisible({ timeout: 30_000 });
});
