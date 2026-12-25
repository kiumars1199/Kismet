// One subscription per account (Dec 25): an account already on a plan could be handed a second subscription's payment page by the
// server (a second tab that still showed Free, or a request made by hand). Only the pricing page sent it to the billing portal.
import { expect, test, type Page } from "./fixtures";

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
const ask = (page: Page, price: string) => page.evaluate(async (p) => {
  const r = await fetch("/api/stripe/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ price: p }) });
  return { status: r.status, body: (await r.json()) as { url?: string; error?: string } };
}, price);

test("a Free account gets a checkout; once on a plan, a second one is refused and the page says where to go", async ({ page, context }) => {
  await signIn(page, `one-sub-${Date.now()}@example.com`);

  // a second tab opened while still Free: it keeps showing "Start trial" after the first tab has paid
  const stale = await context.newPage();
  // it must have heard "Free" before the plan is bought: heard after, it knows the plan and opens the portal, as it should (CI, Dec 25)
  const heard = stale.waitForResponse((r) => new URL(r.url()).pathname === "/api/me");
  await stale.goto("/pricing");
  expect(((await (await heard).json()) as { tier: string }).tier).toBe("free");
  await expect(stale.getByTestId("checkout-premium")).toBeVisible();

  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expect.poll(async () => ((await (await page.request.get("/api/me")).json()) as { tier: string }).tier, { timeout: 30_000 }).toBe("pro");

  // asked by hand, for the same plan and for another one
  for (const price of ["pro_monthly", "premium_yearly"]) {
    const r = await ask(page, price);
    expect(r.status, price).toBe(409);
    expect(r.body.url, price).toBeUndefined();
    expect(r.body.error, price).toBe("You already have a plan. To change or cancel it, open Manage billing on your Account page.");
  }

  // the stale tab's button: no payment page opens, and the reason is on screen
  await stale.getByTestId("checkout-premium").click();
  await expect(stale.getByText("You already have a plan. To change or cancel it, open Manage billing on your Account page.")).toBeVisible({ timeout: 15_000 });
  await expect(stale).toHaveURL(/\/pricing/);
  await stale.close();

  // the plan is untouched, and the account page still offers the portal
  expect(((await (await page.request.get("/api/me")).json()) as { tier: string }).tier).toBe("pro");
  await page.goto("/account");
  await expect(page.getByRole("button", { name: /Manage billing/ })).toBeVisible();

  // on a break the site is only the pause screen; the plan renews all the same, so billing stays one tap away (Dec 25)
  await page.getByTestId("pause-30d").click();
  await page.getByTestId("pause-confirm").click();
  await expect(page.getByTestId("pause-screen")).toContainText("Your plan keeps renewing, unless you cancel it.", { timeout: 30_000 });
  const portal = page.waitForResponse((r) => r.url().endsWith("/api/stripe/portal"));
  await page.getByRole("button", { name: "Manage billing or cancel" }).click();
  expect((await portal).status()).toBe(200);
  await expect(page.getByTestId("pause-screen")).toBeVisible();
});
