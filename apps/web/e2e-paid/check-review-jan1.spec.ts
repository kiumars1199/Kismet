// Four things an independent read of Check a bet found (Jan 1), each confirmed in a browser before it was fixed.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const fresh = (page: import("@playwright/test").Page, tag: string) => page.setExtraHTTPHeaders({ "x-e2e-device": `${tag}-${Date.now()}` });
const BET = "/check?m=6417673&side=1";

test("words searched from a result's page: the rows, and no placeholder pulsing under them", async ({ page }) => {
  await fresh(page, "skel");
  await page.goto(BET);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder("Team, topic or a link").fill("soccer");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(/bets found/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-skeleton")).toHaveCount(0);   // it was 1000 px tall and never went
});

test("a bet that is not found, then a letter typed: no placeholder either", async ({ page }) => {
  await fresh(page, "skel2");
  await page.goto("/check?m=999999999&side=0");
  await expect(page.getByTestId("check-missing")).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder("Team, topic or a link").fill("n");
  await expect(page.getByTestId("check-missing")).toHaveCount(0);
  await expect(page.getByTestId("check-skeleton")).toHaveCount(0);
});

test("asked to slow down is not the daily limit: it says so, and the free check is still there", async ({ page }) => {
  await fresh(page, "fast");
  await page.route("**/api/check", (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 429, headers: { "Retry-After": "30", "content-type": "application/json" }, body: JSON.stringify({ error: "Too many tries. Wait 30 seconds." }) })
    : route.continue());
  await page.goto(BET);
  await expect(page.getByRole("alert").filter({ hasText: "Too many tries in a short time. Wait a minute, then try again." })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("You've used today's free check")).toHaveCount(0);
  await expect(page.getByTestId("check-again")).toBeVisible();   // a way on without reloading
  await expect(page.getByText("0 checks left today")).toHaveCount(0);
  // the real answer, once it is let through: the check was never used. While it is looked up again the placeholder holds its room.
  await page.unroute("**/api/check");
  await page.route("**/api/check", async (route) => { await new Promise((r) => setTimeout(r, 1_200)); await route.continue(); });
  await page.getByTestId("check-again").click();
  await expect(page.getByTestId("check-skeleton")).toBeVisible();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-skeleton")).toHaveCount(0);
});

test("a search that fails does not leave the last search's rows under its error", async ({ page }) => {
  await fresh(page, "stale");
  await page.goto("/check?find=nfl");
  await expect(page.getByText(/bets found/)).toBeVisible({ timeout: 30_000 });
  await page.route("**/api/check/search*", (route) => route.abort());
  await page.getByPlaceholder("Team, topic or a link").fill("soccer");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/bets found/)).toHaveCount(0);
  await expect(page.getByTestId("check-hits").getByRole("button")).toHaveCount(0);
});

test("a price just under our chance that the fee outweighs: the sentence no longer contradicts the label", async ({ page }) => {
  await fresh(page, "fee");
  await page.goto("/check?m=6654452&side=0");   // our chance 89%
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("check-price").fill("88.5");
  await expect(page.getByTestId("check-verdict")).toHaveText("OVERPRICED");
  const card = page.getByTestId("check-verdict-card");
  // it read "Priced above our chance. Our chance is 1 point above the price."
  // under one point it carries the decimal the Gap tile shows (Jan 2: it said "1 point" beside the tile's "+0.7 pts")
  await expect(card).toContainText("Priced above our chance once the fee is counted. Before the fee, our chance is 0.7 points above the price.");
  await expect(page.getByTestId("chk-edge")).toContainText("0.7");   // the tile, under Details
  await expect(card).not.toContainText("Priced above our chance. Our chance is");
  // a point lower the fee no longer outweighs it, and the plain sentence is back
  await page.getByTestId("check-price").fill("88");
  await expect(page.getByTestId("check-verdict")).toHaveText("FAIR");
  await expect(card).toContainText("Fair. Our chance is 1 point above the price.");
});

test("a Kismet bet link pasted into the box: the result gets that bet's address, so a refresh keeps it", async ({ page }) => {
  await fresh(page, "own-link");
  await page.goto("/check");
  await page.getByPlaceholder("Team, topic or a link").fill("https://kismetodds.com/m/6417673?side=1");   // as the Share button copies it
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/);
  await page.reload();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-yours")).toContainText("Texans");
});

