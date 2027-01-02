// Jan 2: "Couldn't start checkout. Try again." stayed under the plan's button after the switch from Yearly to Monthly, next to a price
// that had never been tried.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a checkout that failed: its line goes when the billing period is switched, and comes back only with a new failure", async ({ page }) => {
  const email = `err-period-${Date.now()}@example.com`;
  await page.route("**/api/stripe/checkout", (r) => r.fulfill({ status: 500, contentType: "text/html", body: "<html>bad</html>" }));
  await page.goto("/signup?next=%2Fpricing");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url).catch(() => undefined);
  await page.waitForLoadState("load");

  await page.goto("/pricing");
  const button = page.getByTestId("checkout-pro");
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
  const line = page.getByRole("alert").filter({ hasText: "Couldn't start checkout" });
  await expect(line).toBeVisible({ timeout: 15_000 });

  const other = page.getByRole("radio", { checked: false });
  await other.click();
  await expect(line).toHaveCount(0);                 // the other period has not been tried
  await expect(button).toBeEnabled();

  await button.click();                              // tried, and failed, on this one too: said again
  await expect(line).toBeVisible({ timeout: 15_000 });
});
