// A bet's lookup that never got an answer (Dec 28): "Couldn't reach Kismet. Check your connection and try again." and nothing to try it
// with. A row tapped on a weak signal left an empty page (the rows had gone), and a result's own address, opened as the signal dropped,
// left only the browser's reload. "Try again" asks for the same bet.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

const MESSAGE = "Couldn't reach Kismet. Check your connection and try again.";

test("a row tapped with no signal: Try again brings the answer once the signal is back", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `again-row-${Date.now()}` });
  await page.goto("/check?find=nfl");
  const rows = page.getByTestId("check-hits").getByRole("button");
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  const again = page.getByTestId("check-again");
  await expect(again).toHaveCount(0);

  await page.route("**/api/check", (r) => r.abort());
  await rows.first().click();
  await expect(page.getByTestId("check-problem")).toHaveText(MESSAGE, { timeout: 30_000 });
  await expect(again).toBeVisible();
  await expect(again).toHaveText("Try again");
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // still no signal: the same message, as a new alert (so it is read out again), and the button is still there
  await page.getByTestId("check-problem").evaluate((el) => el.setAttribute("data-first", "1"));
  await again.click();
  await expect(page.getByTestId("check-problem")).toHaveText(MESSAGE);
  await expect(again).toBeEnabled();
  await expect(page.locator('[data-testid="check-problem"][data-first]')).toHaveCount(0);

  await page.unroute("**/api/check");
  await again.click();
  await expect(page.getByTestId("check-verdict-card")).toBeVisible({ timeout: 30_000 });
  await expect(again).toHaveCount(0);
  await expect(page.getByTestId("check-problem")).toHaveCount(0);
  await expect(page).toHaveURL(/\/check\?m=/);
});

test("a result's own address opened with no signal: Try again loads that bet and side", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `again-open-${Date.now()}` });
  await page.route("**/api/check", (r) => r.abort());
  await page.goto("/check?m=6417673&side=1");
  const again = page.getByTestId("check-again");
  await expect(page.getByTestId("check-problem")).toHaveText(MESSAGE, { timeout: 30_000 });
  await expect(again).toBeVisible();
  await page.unroute("**/api/check");
  await again.click();
  await expect(page.getByTestId("check-verdict-card")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-verdict-card")).toContainText("Your bet: Texans");
  await expect(again).toHaveCount(0);
});

test("a search that failed has no Try again: Check is still there with the words in the box", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `again-search-${Date.now()}` });
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  await page.route("**/api/check/search**", (r) => r.abort());
  await page.getByLabel("Bet link or words").fill("nfl");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("check-problem")).toHaveText(MESSAGE, { timeout: 30_000 });
  await expect(page.getByTestId("check-again")).toHaveCount(0);
});

test("a pasted link that failed has none either: the link is still in the box, and Check asks again", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `again-link-${Date.now()}` });
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  await page.route("**/api/check", (r) => r.abort());
  const link = "https://polymarket.com/event/some-game/some-bet";
  await page.getByLabel("Bet link or words").fill(link);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("check-problem")).toHaveText(MESSAGE, { timeout: 30_000 });
  await expect(page.getByTestId("check-again")).toHaveCount(0);
  await expect(page.getByLabel("Bet link or words")).toHaveValue(link);
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeEnabled();
});
