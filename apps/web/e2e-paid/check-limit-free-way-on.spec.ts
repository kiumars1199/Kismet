// Two dead ends on Check a bet (Jan 1, independent read).
// 1. Signed out, the daily count is per connection, and the card that says it is used offered only "See plans": no free way on.
// 2. A bet opened by its address that failed on the server said "Try again in a moment" with nothing to tap.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const fresh = (page: import("@playwright/test").Page, tag: string) => page.setExtraHTTPHeaders({ "x-e2e-device": `${tag}-${Date.now()}` });
const BET = "/check?m=6417673&side=1", OTHER = "/check?m=6654452&side=0";

test("signed out at the limit: it says whose check was used, and signing up free is the way on, back to this bet", async ({ page }) => {
  await fresh(page, "limit-out");
  await page.goto(BET);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.goto(OTHER);
  const card = page.getByTestId("check-upgrade");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("Today's free check on this connection has been used. Sign up free to get your own check every day.", { timeout: 15_000 });
  const signup = page.getByTestId("check-limit-signup");
  await expect(signup).toHaveText("Sign up free");
  expect(decodeURIComponent((await signup.getAttribute("href"))!)).toBe("/signup?next=/check?m=6654452&side=0");
  await expect(card.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  await expect(signup).toBeInViewport();
  await expect(page.getByTestId("check-trial")).toHaveText("On Pro or Premium, your first 7 days are free. Cancel anytime.");   // names the paid plans: not "the free account lasts 7 days"
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await signup.click();
  await expect(page).toHaveURL(/\/signup\?next=/, { timeout: 30_000 });
});

// Review, Jan 1: the link went back to the address, which a pasted link that meets the limit leaves as it was: the bet already seen.
test("signed out, a pasted link meets the limit: Sign up free comes back to the pasted bet, and the card never shows the other button first", async ({ page }) => {
  const device = `limit-paste-${Date.now()}`;
  await page.setExtraHTTPHeaders({ "x-e2e-device": device });
  await page.goto(BET);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Bet link or words").fill("https://kismetodds.com/m/6654452?side=0");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const signup = page.getByTestId("check-limit-signup");
  await expect(signup).toBeVisible({ timeout: 30_000 });
  expect(decodeURIComponent((await signup.getAttribute("href"))!)).toBe("/signup?next=/check?m=6654452&side=0");

  // opened by its address, the card is in the page as the server sent it: already the signed-out one, before any code runs
  const html = await (await page.request.get(OTHER, { headers: { "x-e2e-device": device } })).text();
  expect(html).toContain("check-limit-signup");
  expect(html).toContain("Today&#x27;s free check on this connection has been used.");
});

test("a bet opened by its address that fails on the server: Try again is there, and brings the bet", async ({ page }) => {
  await fresh(page, "five-hundred");
  let fail = true;
  await page.route("**/api/check", (route) => fail && route.request().method() === "POST"
    ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "boom" }) })
    : route.continue());
  await page.goto(BET);
  await expect(page.getByRole("alert").filter({ hasText: "Something went wrong. Try again in a moment." })).toBeVisible({ timeout: 30_000 });
  const again = page.getByTestId("check-again");
  await expect(again).toBeVisible();
  fail = false;
  await again.click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await expect(again).toHaveCount(0);
});
