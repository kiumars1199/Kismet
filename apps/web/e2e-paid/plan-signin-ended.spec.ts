// The sign-in ended while Pricing was open (signed out in another tab, or the session ran out). "Start trial" answered "Sign in to use
// this." and stayed where it was: a dead end on the button that takes payment (Dec 25). Now it goes to Log in and comes back to the plan.
import { expect, test } from "./fixtures";

test("Start trial after the sign-in ended: Log in, then straight to that plan's checkout", async ({ page, context }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `signin-ended-${Date.now()}@example.com`, password = "a long password 1";
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/);

  await page.goto("/pricing");
  await page.getByRole("radio", { name: /Monthly/ }).click();
  const start = page.getByTestId("checkout-pro");
  await expect(start).toBeVisible();   // a signed-in Free user's button
  await context.clearCookies();        // the sign-in ends under the open page

  await start.click();
  await expect(page).toHaveURL(/\/login\?next=%2Fpricing%3Fstart%3Dpro_monthly/);
  await expect(page.getByText("Sign in to use this.")).toHaveCount(0);

  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(password);
  const box = page.getByRole("checkbox");
  if (await box.count()) await box.check();
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 30_000 });   // the mock checkout pays and returns
  await expect(page.getByRole("main")).toContainText("Pro");
});
