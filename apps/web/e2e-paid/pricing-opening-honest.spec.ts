// Jan 2 (hunt on Pricing). While a checkout was opening: (1) the Monthly/Yearly switch still answered, so the card could read
// "$11.99/mo … Opening checkout…" while the yearly plan was being bought; (2) back from sign-up with Premium chosen, the page sat at its
// top with nothing said: "Opening checkout…", and the error if it failed, were on Premium's card a screen and a half down.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

const signUp = async (page: Page, next: string) => {
  const email = `open-honest-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.setExtraHTTPHeaders({ "x-e2e-device": `open-honest-${Date.now()}-${Math.random()}` });
  await page.goto(`/signup?next=${encodeURIComponent(next)}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("checkbox").check();
  await page.getByRole("tab", { name: "Email link" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  return ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string }).url;
};
const finish = async (page: Page) => { const go = page.getByRole("button", { name: /sign in/i }); if (await go.count()) await go.first().click(); };

test("the period cannot be switched while a checkout is opening", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(await signUp(page, "/"));
  await finish(page);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });   // a new account: setup first
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.waitForURL((u) => !u.pathname.includes("onboarding"), { timeout: 60_000 });
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  const sent: string[] = [];
  let release = () => {};
  await page.route("**/api/stripe/checkout", async (r) => { sent.push(r.request().postData() ?? ""); await new Promise<void>((ok) => { release = ok; }); await r.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });

  const plans = page.locator("[data-period]");
  await expect(plans).toHaveAttribute("data-period", "yearly");
  await page.getByTestId("checkout-pro").click();
  await expect(page.getByTestId("checkout-pro")).toHaveText("Opening checkout…");
  const group = page.getByRole("radiogroup", { name: "Billing period" });
  await expect(group).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByTestId("period-monthly")).toHaveAttribute("aria-disabled", "true");
  await page.getByTestId("period-monthly").click({ force: true });
  await group.press("ArrowLeft");
  await page.evaluate(() => { window.location.hash = "monthly"; });   // the mark an early tap leaves in the address
  await expect(plans).toHaveAttribute("data-period", "yearly");            // what is being bought is what the card shows
  expect(sent).toEqual([JSON.stringify({ price: "pro_yearly" })]);

  release();                                                               // the request ends (here: it fails) and the switch is back
  await expect(page.getByTestId("checkout-pro")).not.toHaveText("Opening checkout…");
  await expect(group).not.toHaveAttribute("aria-disabled", "true");
  await page.getByTestId("period-monthly").click();
  await expect(plans).toHaveAttribute("data-period", "monthly");
});

test("back from sign-up with Premium chosen: its card is on screen while checkout opens, and when it fails", async ({ page }) => {
  test.setTimeout(180_000);
  let release = () => {};
  await page.route("**/api/stripe/checkout", async (r) => { await new Promise<void>((ok) => { release = ok; }); await r.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  await page.goto(await signUp(page, "/pricing?start=premium_yearly"));
  await finish(page);
  await page.waitForURL(/\/pricing/, { timeout: 60_000 });
  const premium = page.getByTestId("checkout-premium");
  await expect(premium).toHaveText("Opening checkout…", { timeout: 30_000 });
  await expect(premium).toBeInViewport({ ratio: 1 });
  release();
  const failed = page.getByRole("alert").filter({ hasText: "Couldn't start checkout. Try again." });
  await expect(failed).toBeVisible();
  await expect(failed).toBeInViewport({ ratio: 1 });
});
