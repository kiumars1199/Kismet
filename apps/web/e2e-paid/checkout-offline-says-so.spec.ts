// Jan 2: "Start trial" with no connection answered "Couldn't start checkout. Try again." It now says the phone is offline, and when the
// connection is back, that it is and what to do.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("offline: the plan button says so; back online it says that too, and the next tap opens checkout", async ({ page, context }) => {
  test.setTimeout(120_000);
  const email = `offline-checkout-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"), { timeout: 30_000 });
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");

  const pro = page.getByTestId("checkout-pro").first();
  await context.setOffline(true);
  await pro.click();
  const line = page.getByText("You're offline, so checkout didn't open. Check your connection, then tap again.");
  await expect(line).toBeVisible();
  await expect(pro).toBeEnabled();
  await context.setOffline(false);
  await expect(line).toHaveCount(0);
  await expect(page.getByText("You're back online. Tap again.")).toBeVisible();
  await pro.click();
  await page.waitForURL(/\/account/, { timeout: 45_000 });   // the test build's checkout goes straight through
});
