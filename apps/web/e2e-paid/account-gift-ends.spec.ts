// A gifted plan with an end date (the one-month invite reward): Account said the plan was a gift but never when it ends (Dec 25).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, timezoneId: "America/New_York" });

test("Account names the day a gifted plan ends, and says nothing new for a gift with no end", async ({ page }) => {
  const email = `gift-ends-${Date.now()}@example.com`;
  await page.goto("/login?next=/account");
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
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });

  const me = await (await page.request.get("/api/me")).json();
  const set = async (data: Record<string, unknown>) => expect((await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data,
  })).status()).toBeLessThan(300);

  await set({ comp_tier: "premium", comp_expires_at: "2099-03-15T18:00:00Z" });
  await page.goto("/account");
  await expect(page.getByTestId("plan-name")).toHaveText("Premium");
  await expect(page.getByTestId("billing-note")).toHaveText("Your plan was given to you by Kismet and runs until March 15, 2099. There's no subscription, so nothing to cancel or bill.");
  await expect(page.getByTestId("manage-billing")).toHaveCount(0);

  await set({ comp_tier: "premium", comp_expires_at: null });
  await page.goto("/account");
  await expect(page.getByTestId("billing-note")).toHaveText("Your plan was given to you by Kismet: there's no subscription, so nothing to cancel or bill.");
});
