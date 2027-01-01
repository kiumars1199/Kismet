// A trial started from Pricing signs up and pays without ever seeing setup (Jan 1, first-time visitor review): Today then opened on every
// topic, and setup turned up unasked at the next log-in. The button after payment leads to setup, which ends on Today.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Pricing → sign up → pay → Pick your sports → setup → Today", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `paid-setup-${Date.now()}@example.com`;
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
  // a new account is sent through setup on the way; this visitor skips past it by going straight to the plans, as a trial link does
  await page.goto("/pricing");
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  const next = page.getByTestId("checkout-next");
  await expect(next).toHaveText("Pick your sports", { timeout: 60_000 });
  await expect(next).toBeVisible();
  await next.click();
  await expect(page).toHaveURL(/\/onboarding\?next=%2F/, { timeout: 30_000 });
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  const bar = page.getByTestId("onboarding-bar");
  await expect(async () => { await bar.getByRole("button", { name: "Next" }).click(); await expect(page).toHaveURL(/#step-2$/, { timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  await bar.getByRole("button", { name: "Next" }).click();
  await bar.getByRole("button", { name: "Show my list" }).click();
  await expect(page).toHaveURL((u) => u.pathname === "/", { timeout: 30_000 });
  // setup is done: the account page's button is the plain one now
  await page.goto("/account?checkout=success");
  await expect(page.getByTestId("checkout-next")).toHaveText("See today's bets", { timeout: 30_000 });
});

// Stripe's confirmation a moment late (the usual case): the page waits, finds the plan and loads again. It used to load plain /account,
// which dropped the notice and this button with it.
test("the plan showing a few seconds late still ends on the notice and its button", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `paid-late-${Date.now()}@example.com`;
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
  await page.goto("/pricing");
  // until told otherwise, the account reads as Free: the confirmation has not landed
  let late = true;
  await page.route("**/api/me*", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: late && body && typeof body === "object" && "tier" in body ? { ...body, tier: "free", status: null } : body });
  });
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expect(page.getByTestId("checkout-status")).toHaveText("Confirming with Stripe…", { timeout: 30_000 });
  late = false;
  await expect(page.getByTestId("checkout-status")).toContainText("Your free trial has started.", { timeout: 30_000 });
  await expect(page).toHaveURL(/\/account\?checkout=success$/);
  await expect(page.getByTestId("checkout-next")).toHaveText("Pick your sports");
  await expect(page.getByTestId("checkout-next")).toBeVisible();
});
