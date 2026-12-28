// /account?checkout=success on an account that never paid (Dec 28): an old address from the browser's history. After a minute it said
// "Checkout complete." over "Free plan". Now it claims nothing it can't know.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a Free account at /account?checkout=success is never told its checkout is complete", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `unpaid-${Date.now()}@example.com`;
  await page.goto("/signup");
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
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });

  await page.goto("/account?checkout=success");
  const line = page.getByTestId("checkout-status");
  await expect(line).toHaveText("Confirming with Stripe…");
  await expect(line).toHaveText("No new plan is showing on this account yet. If you just paid, it can take a few minutes: refresh this page shortly.", { timeout: 90_000 });
  await expect(page.getByText(/Checkout complete|Payment confirmed|trial has started/)).toHaveCount(0);
  await expect(page.getByTestId("plan-name")).toHaveText("Free");
  await expect(page).toHaveURL(/\/account$/);   // the mark is out of the address
  await page.reload();
  await expect(page.getByTestId("checkout-status")).toHaveCount(0);   // a refresh does not start the wait again
});
