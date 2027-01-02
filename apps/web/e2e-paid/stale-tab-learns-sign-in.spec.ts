// One browser, two tabs (Dec 27). A Pricing tab left open while its owner signed up in another tab kept "Log in | Sign up" and "Start
// trial" buttons that led to the sign-up page, which sends a signed-in person straight back to Pricing: a loop with no checkout until a
// manual reload. The open tab now learns of the sign-in by itself, and of a sign-out the same way.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a Pricing tab open during sign-up in another tab becomes the signed-in page by itself; and signed out again after sign-out", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign up" })).toBeVisible();
  await expect(page.getByTestId("start-free")).toBeVisible();

  // sign up in a second tab of the same browser
  const email = `two-tabs-${Date.now()}@example.com`;
  const b = await context.newPage();
  await b.goto("/signup");
  await expect(async () => {
    await b.getByRole("tab", { name: "Email link" }).click();
    await expect(b.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await b.getByLabel("Email", { exact: true }).fill(email);
  await b.getByRole("checkbox").check();
  await b.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(b.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await b.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await b.goto(url);
  await b.waitForURL(/\/onboarding/, { timeout: 60_000 });

  // the first tab, untouched: no "Sign up" in its header any more, and the Free card is this account's plan
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign up" })).toHaveCount(0, { timeout: 30_000 });
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByTestId("start-free")).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="plan-free"]').getByRole("link", { name: "Your plan" })).toBeVisible({ timeout: 30_000 });
  // and Start trial is the checkout now, not the sign-up page
  await page.locator('[data-plan-button="pro"] :is(a, button)').first().click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 30_000 });   // the test checkout pays and returns here

  // sign out in the second tab: the first one is a signed-out page again, by itself
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await b.goto("/account");
  await b.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(b.getByRole("banner").getByRole("link", { name: "Sign up" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign up" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("start-free")).toBeVisible();
});
