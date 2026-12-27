// "Check your email" (Dec 24): no way to get another email but typing the address again. "Send it again" sends a new link to the same
// address after a minute; the new link signs the visitor in. Supabase: the in-app mock.
import { expect, test } from "./fixtures";

test("phone: Send it again is held for a minute, then sends a link that works", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await page.clock.install();
  const email = `resend-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const first = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()).url as string;

  const again = page.getByTestId("resend-email");
  await expect(again).toHaveText("Send it again in a minute");   // Dec 27: held, and it says when
  await expect(again).toBeDisabled();
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await page.clock.fastForward(61_000);
  await expect(again).toBeEnabled();
  await expect(again).toHaveText("Send it again");
  await again.click();
  await expect(page.getByTestId("resend-note")).toHaveText("Sent again. Open the newest email.", { timeout: 30_000 });
  await expect(again).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  const second = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()).url as string;
  expect(second).not.toBe(first);
  await page.goto(second);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });   // signed in: a new account goes to setup
});
