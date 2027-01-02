// Pricing on a paid plan nobody is billed for (the invite reward, a comp, an admin account). "Switch to Pro" asked Stripe's billing portal
// for an account that does not exist: "No billing account yet" (Dec 25). The plan below theirs now says it is included; the plan above
// theirs is bought like any other.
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
/** A gifted plan through the mock database (service role), as the invite reward and a comp grant write it: no Stripe subscription. */
async function gift(page: Page, tier: "pro" | "premium") {
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: tier },
  });
  expect(res.status()).toBeLessThan(300);
  const now = await (await page.request.get("/api/me")).json();
  expect(now.tier).toBe(tier);
  expect(now.status ?? null).toBeNull();
}

test("gifted Premium: the Pro card says it is included, and nothing asks the billing portal", async ({ page }) => {
  await signIn(page, `gift-prem-${Date.now()}@example.com`);
  await gift(page, "premium");
  const portal: string[] = [];
  page.on("request", (r) => { if (/\/api\/stripe\/(portal|checkout)$/.test(new URL(r.url()).pathname)) portal.push(r.url()); });
  await page.goto("/pricing");
  const pro = page.locator('[data-plan-button="pro"]');
  await expect(pro.getByRole("link", { name: "Included in your plan" })).toHaveAttribute("href", "/account");
  await expect(page.locator('[data-plan-button="premium"]').getByRole("link", { name: "Your plan" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Switch to/ })).toHaveCount(0);
  await pro.getByRole("link", { name: "Included in your plan" }).click();
  await expect(page).toHaveURL(/\/account$/);
  expect(portal).toEqual([]);
});

test("gifted Pro: Premium is bought through a checkout, not the billing portal", async ({ page }) => {
  await signIn(page, `gift-pro-${Date.now()}@example.com`);
  await gift(page, "pro");
  const asked: string[] = [];
  await page.route("**/api/stripe/portal", (r) => { asked.push("portal"); return r.continue(); });
  await page.route("**/api/stripe/checkout", async (r) => {
    asked.push(`checkout ${r.request().postData()}`);
    const res = await r.fetch();                      // the real route: it must accept this account
    expect(res.status(), await res.text()).toBe(200);
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url: "/account" }) });   // and stop before the mock pays
  });
  await page.goto("/pricing");
  await page.getByRole("radio", { name: /Monthly/ }).click();
  await expect(page.locator('[data-plan-button="pro"]').getByRole("link", { name: "Your plan" })).toBeVisible();
  await page.getByTestId("checkout-premium").click();
  await expect(page).toHaveURL(/\/account$/, { timeout: 30_000 });
  expect(asked).toEqual([`checkout {"price":"premium_monthly"}`]);
  await expect(page.getByText("No billing account yet")).toHaveCount(0);
});
