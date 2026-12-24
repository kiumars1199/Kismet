// Dec 24: with no signal, All markets blamed "the data server" and stayed failed after the signal came back.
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

test("no connection: the list says so, and loads by itself once it's back", async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `offline-list-${Date.now()}@example.com`);
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("markets-tools").click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Most likely to win" }).first().click();
  await expect(page.getByText("You're offline.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Your markets will load as soon as you're connected again.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("You're offline.")).toBeHidden({ timeout: 15_000 });
  await expect(page.locator("[data-watch]:visible").first()).toBeVisible();
});
