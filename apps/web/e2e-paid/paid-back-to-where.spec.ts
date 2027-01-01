// After paying, everyone landed on Account with one way on, "See today's bets": the bet they had opened Pricing from was lost
// (independent read, Jan 1). The payment card's button now goes back to it.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const BET = "/check?m=6417673&side=1";

test("pay from a bet being checked: the payment card offers the way back to that bet", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `back-where-${Date.now()}@example.com`;
  await page.setExtraHTTPHeaders({ "x-e2e-device": `back-where-${Date.now()}` });
  await page.goto("/login");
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
  // setup first: until it is done the card's button is "Pick your sports", as before
  await expect(page.getByText("Step 1 of 3")).toBeVisible({ timeout: 30_000 });
  const bar = page.getByTestId("onboarding-bar");
  await expect(async () => { await bar.getByRole("button", { name: "Next" }).click(); await expect(page).toHaveURL(/#step-2$/, { timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  await bar.getByRole("button", { name: "Next" }).click();
  await bar.getByRole("button", { name: "Show my list" }).click();
  await expect(page).toHaveURL((u) => u.pathname === "/", { timeout: 30_000 });

  await page.goto(BET);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.goto("/pricing");
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  const next = page.getByTestId("checkout-next");
  await expect(next).toHaveText("Back to where you were", { timeout: 60_000 });
  await expect(next).toHaveAttribute("href", BET);
  await expect(next).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await next.click();
  await expect(page).toHaveURL((u) => u.pathname + u.search === BET, { timeout: 30_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
});
