// After paying, the address kept its "checkout=success" mark, so a phone that brought the tab back days later said "Payment confirmed"
// again with no new payment (Jan 1). The mark goes once the page has been put away; what is on screen then is not touched.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the confirmation stays while it is looked at, and is gone after the page was put away and loaded again", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `once-${Date.now()}@example.com`;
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
  const line = page.getByTestId("checkout-status");
  await expect(line).toContainText("Your free trial has started", { timeout: 60_000 });

  // a refresh while it is in front of them still shows it
  await page.reload();
  await expect(line).toContainText("Your free trial has started", { timeout: 60_000 });
  await expect(page).toHaveURL(/checkout=success/);

  // the phone is locked, or another app opened: the mark leaves the address, and the page itself does not change
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page).toHaveURL(/\/account$/);
  await expect(line).toContainText("Your free trial has started");
  await expect(page.getByTestId("checkout-next")).toBeVisible();

  // brought back later: the plan is there, the confirmation is not
  await page.reload();
  await expect(page.getByTestId("plan-name")).toHaveText("Pro", { timeout: 60_000 });
  await expect(line).toHaveCount(0);
  await expect(page).toHaveURL(/\/account$/);
});
