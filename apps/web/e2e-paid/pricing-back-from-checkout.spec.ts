// A plan picked before sign-up comes back as /pricing?start=<plan>, which opens that plan's checkout by itself. Back from the payment
// page loaded that address again and opened another checkout: every Back threw the visitor forward (Dec 25). Back now lands on Pricing.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Back from the payment page lands on Pricing, on the period picked, and opens no second checkout", async ({ page }) => {
  const email = `back-pay-${Date.now()}@example.com`;
  // a payment page nobody pays on (the mock's own finishes at once)
  const PAY = "http://127.0.0.1:3100/e2e-pay-standin";
  let started = 0;
  await page.route("**/api/stripe/checkout", (r) => { started++; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url: PAY }) }); });
  await page.route(PAY, (r) => r.fulfill({ status: 200, contentType: "text/html", headers: { "cache-control": "no-store" }, body: "<title>pay</title><h1>Payment page</h1>" }));

  await page.goto(`/signup?next=${encodeURIComponent("/pricing?start=pro_monthly")}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };

  // the email link, in a tab of its own (as a mail app opens it): confirm → Pricing → the plan's checkout, by itself, once
  const tab = await page.context().newPage();
  await tab.route("**/api/stripe/checkout", (r) => { started++; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url: PAY }) }); });
  await tab.route(PAY, (r) => r.fulfill({ status: 200, contentType: "text/html", headers: { "cache-control": "no-store" }, body: "<title>pay</title><h1>Payment page</h1>" }));
  await tab.goto(url).catch(() => undefined);
  await expect(tab).toHaveURL(PAY, { timeout: 30_000 });
  expect(started).toBe(1);

  await tab.goBack();
  await expect(tab).toHaveURL(/\/pricing$/, { timeout: 15_000 });
  await expect(tab.getByRole("radio", { name: /Monthly/ })).toBeChecked();   // the period they picked, not back to Yearly
  await expect(tab.getByTestId("checkout-pro")).toBeEnabled();
  await tab.waitForTimeout(3000);
  expect(started, "Back opened no checkout").toBe(1);
  await expect(tab).toHaveURL(/\/pricing$/);

  // and the button still works when they do want it
  await tab.getByTestId("checkout-pro").click();
  await expect(tab).toHaveURL(PAY, { timeout: 30_000 });
  expect(started).toBe(2);
  await tab.close();
});
