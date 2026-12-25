// Someone already signed in who lands on Sign up or Log in is forwarded to where the address says (?next=). Nobody gets there by signing
// in, only by Back or an old link, and a plan link there (/pricing?start=…) opened that plan's checkout by itself (Dec 25: two Backs from
// the payment page). The forward now goes to plain Pricing; every other destination is as it was.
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

test("signed in on Free: Sign up and Log in with a plan link forward to Pricing and open no checkout", async ({ page }) => {
  await signIn(page, `fwd-${Date.now()}@example.com`);
  const started: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/stripe/checkout") started.push(r.url()); });
  for (const from of ["/signup", "/login"]) {
    await page.goto(`${from}?next=${encodeURIComponent("/pricing?start=pro_monthly")}`);
    await expect(page, from).toHaveURL(/\/pricing$/);
    await expect(page.getByTestId("checkout-pro")).toBeEnabled();
    await page.waitForTimeout(2500);
    expect(started, `${from} opened no checkout`).toEqual([]);
    await expect(page).toHaveURL(/\/pricing$/);
  }
  // other destinations are untouched
  await page.goto(`/signup?next=${encodeURIComponent("/check?find=colts")}`);
  await expect(page).toHaveURL(/\/check\?find=colts$/);
  await page.goto("/login?next=/account");
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/signup");
  await expect(page).not.toHaveURL(/\/signup/);
});
