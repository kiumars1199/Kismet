// Pricing's header for someone already on a paid plan (Dec 27). It told them to "Upgrade for every bet in each range", which they
// already see. It says which plan they are on. A visitor, and someone on Free, still read the upgrade line.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function signIn(page: Page, email: string) {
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
/** A paid plan through the mock database (service role), as a comp grant writes it. */
async function plan(page: Page, tier: "pro" | "premium") {
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: tier },
  });
  expect(res.status()).toBeLessThan(300);
  expect((await (await page.request.get("/api/me")).json()).tier).toBe(tier);
  await page.goto("/pricing");
}

test("signed out, then on Free, then on Pro, then on Premium: the header fits each", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/pricing");
  const head = page.locator("header").filter({ has: page.getByRole("heading", { name: "See every bet" }) });
  await expect(head).toContainText("Upgrade for every bet in each range.");
  await expect(page.getByTestId("pricing-on-plan")).toHaveCount(0);

  await signIn(page, `member-head-${Date.now()}@example.com`);   // a new account: Free
  await expect(head).toContainText("Upgrade for every bet in each range.");
  await expect(page.getByTestId("pricing-on-plan")).toHaveCount(0);

  await plan(page, "pro");
  await expect(page.getByTestId("pricing-on-plan")).toHaveText("You're on Pro, so you see every bet in each range.");
  await expect(head).not.toContainText("Upgrade for every bet");
  await expect(head).toContainText("Results are free for everyone.");

  await plan(page, "premium");
  await expect(page.getByTestId("pricing-on-plan")).toHaveText("You're on Premium, so you see every bet in each range.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
