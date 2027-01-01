// Account (independent read, Jan 1): back from paying, "Upgrade to Pro" stood under "Confirming your plan…" (then "Confirming with Stripe…") until the confirmation landed;
// a Free account's delete dialog spoke of cancelling a subscription.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a Free account: no Upgrade card while a payment is being confirmed; the delete dialog does not mention a subscription", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `acct-tidy-${Date.now()}-a-very-long-address-that-has-to-wrap-somewhere@example.com`;
  await page.goto("/signup");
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
  await page.waitForLoadState("load");

  await page.goto("/account");
  await expect(page.getByTestId("account-upgrade")).toBeVisible();   // any other day it is there
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "a long address wraps").toBeLessThanOrEqual(440);

  await page.getByRole("button", { name: "Delete account…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("This permanently deletes your account:");
  await expect(dialog).not.toContainText("subscription");
  const box = (await dialog.boundingBox())!;
  expect(box.x + box.width, "the dialog, with the address in it, fits the screen").toBeLessThanOrEqual(440);
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
  await page.keyboard.press("Escape");

  await page.goto("/account?checkout=success");
  await expect(page.getByTestId("plan-name")).toHaveText("Free");
  await expect(page.getByRole("status").filter({ hasText: /Stripe|Confirming|payment/i }).first()).toBeVisible();
  await expect(page.getByTestId("account-upgrade")).toHaveCount(0);
});
