// Dec 24: Pro and Premium have no daily limit, so a parlay is worked out by itself: at two bets, again when one is added or removed. If the
// server fails, the button is there to try again, and nothing asks over and over.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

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

async function signUpPro(page: Page, email: string) {
  await signUp(page, email);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);   // confirmed text, or the poll already reloaded /account
}
test("Pro on a phone: the answer comes by itself, follows every change, and a failure leaves a button", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `parlay-auto-${Date.now()}@example.com`);
  let calls = 0, fail = false;
  await page.route("**/api/check/combo", (r) => { calls++; return fail ? r.fulfill({ status: 500, body: "{}" }) : r.continue(); });
  await page.goto("/check/combo");
  const add = async (words: string) => {
    await page.locator("#combo-q").fill(words);
    await page.getByTestId("combo-hits").getByRole("button").filter({ hasText: "Kalshi" }).first().click();
  };
  await add("celtics"); await add("texans");
  const pays = page.getByTestId("combo-mult");
  await expect(pays).toHaveText(/^\d+\.\d\dx$/);
  await expect(page.getByTestId("combo-check-btn")).toHaveCount(0);
  const two = await pays.innerText();
  await add("chiefs");
  await expect(page.getByTestId("combo-leg")).toHaveCount(3);
  await expect(pays).toHaveText(/^\d+\.\d\dx$/);
  const three = await pays.innerText();
  expect(parseFloat(three)).toBeGreaterThan(parseFloat(two));
  expect(calls).toBe(2);
  await page.getByRole("button", { name: /^Remove / }).last().click();   // worked out on the page, no request
  await expect(pays).toHaveText(two);
  expect(calls).toBe(2);

  fail = true;
  await add("chelsea");
  const btn = page.getByTestId("combo-check-btn");
  await expect(btn).toBeVisible();
  await expect(page.getByTestId("combo-note")).toHaveText("Couldn't work out this parlay. Try again in a moment.");
  await page.waitForTimeout(1500);
  expect(calls, "one try, not a loop").toBe(3);
  fail = false;
  await btn.click();
  await expect(pays).toHaveText(/^\d+\.\d\dx$/);
});
