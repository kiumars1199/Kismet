// Dec 23: with a slow or failed load of the account, My bets said "No bets yet", My list "Nothing saved yet" and Alerts "No alerts of your own
// yet", as if everything saved were gone.
import { expect, test, type Page } from "./fixtures";

async function signUp(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("saved lists say loading, never empty, until the account has loaded; a failed load says so", async ({ page }) => {
  test.setTimeout(210_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUp(page, `account-loading-${Date.now()}@example.com`);
  let go = () => {};
  const held = new Promise<void>((r) => { go = r; });
  await page.route(/\/api\/data$/, async (r) => { await held; await r.continue(); });
  await page.goto("/bets");
  await expect(page.getByText("Loading your bets…")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/No bets yet/)).toHaveCount(0);
  go();
  await expect(page.getByText(/No bets yet/)).toBeVisible();
  await expect(page.getByText("Loading your bets…")).toHaveCount(0);

  await page.unroute(/\/api\/data$/);
  await page.route(/\/api\/data$/, (r) => r.fulfill({ status: 500, json: { error: "down" } }));
  await page.goto("/account");
  await expect(page.getByTestId("row-alerts")).toContainText("Loading…");
  await expect(page.getByTestId("row-alerts")).toContainText("Turn alerts on or off", { timeout: 60_000 });   // not "None on yet": we could not ask
  await page.goto("/watchlist");
  await expect(page.getByText("Loading your list…")).toBeVisible();
  await expect(page.getByTestId("store-failed")).toContainText("We couldn't load your list.", { timeout: 60_000 });   // after every retry (lib/me.ts ME_RETRY_MS, 30 s)
  await expect(page.getByText("Nothing saved yet")).toHaveCount(0);
  await page.unroute(/\/api\/data$/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Nothing saved yet")).toBeVisible({ timeout: 30_000 });
});
