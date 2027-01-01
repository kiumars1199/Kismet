// "Delete account" on an account that has just started a plan (Jan 1). Deleting asks Stripe what the account has and cancels all of it
// before the account goes; this walks that path end to end against the test Stripe: pay, delete, and the account is gone with its plan.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("sign up, start a trial, delete the account: it goes through, and says any subscription was canceled", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `paid-then-gone-${Date.now()}@example.com`;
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
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expect(page.getByTestId("plan-name")).toHaveText("Pro", { timeout: 60_000 });

  await page.goto("/account");
  await page.getByRole("button", { name: "Delete account…" }).click();
  await page.getByLabel(`Type ${email} to confirm`).fill(email);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/account" && r.request().method() === "DELETE");
  await page.getByRole("button", { name: "Delete permanently" }).click();
  expect((await answer).status()).toBe(200);
  await expect(page).toHaveURL(/\/\?deleted=1/, { timeout: 30_000 });
  await expect(page.getByTestId("deleted-notice")).toHaveText("Your account is deleted, with everything saved in it. Any subscription was canceled.");
  // and it is really gone: the same address signs nobody in to a plan
  expect(((await (await page.request.get("/api/me")).json()) as { user: unknown }).user).toBeNull();
});
