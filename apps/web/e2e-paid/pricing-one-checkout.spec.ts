// While one plan's checkout is opening, the other plan's button stayed tappable (Dec 28, interruption review): on a slow connection
// "Start trial" on Pro, then on Premium, sent two checkout requests. Every plan button is now off while one is opening.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("slow checkout: the other plan's button is off, one request is sent, and a failure frees both", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `onecheckout-${Date.now()}@example.com`;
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
  const pro = page.getByTestId("checkout-pro"), premium = page.getByTestId("checkout-premium");
  await expect(pro).toBeEnabled({ timeout: 30_000 });

  // a checkout that takes 3 s and then fails: nothing is bought in this test
  const asked: string[] = [];
  await page.route("**/api/stripe/checkout", async (route) => {
    asked.push(route.request().postData() ?? "");
    await new Promise((r) => setTimeout(r, 3_000));
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Couldn't start checkout. Try again." }) });
  });
  await pro.click();
  await expect(pro).toHaveText("Opening checkout…");
  await expect(premium).toBeDisabled();
  await expect(premium).not.toHaveText("Opening checkout…");
  await premium.click({ force: true }).catch(() => {});
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't start checkout" })).toBeVisible({ timeout: 15_000 });
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain("pro_");
  // after the failure both work again
  await expect(pro).toBeEnabled();
  await expect(premium).toBeEnabled();
  await premium.click();
  await expect(premium).toHaveText("Opening checkout…");
  await expect(pro).toBeDisabled();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toContain("premium_");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't start checkout" })).toBeVisible({ timeout: 15_000 });
  await expect(pro).toBeEnabled();

  // The sticky bar's button goes away as the page is scrolled (Dec 28, code review): that let go of the lock while its checkout was
  // still opening, and the cards' buttons came back to life.
  await page.evaluate(() => window.scrollTo(0, 1400));
  const sticky = page.getByTestId("plans-sticky");
  await expect(sticky).toBeVisible({ timeout: 10_000 });
  await sticky.getByRole("button").click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(sticky).toHaveCount(0);
  await expect(pro).toBeDisabled();
  await expect(premium).toBeDisabled();
  await expect.poll(() => asked.length).toBe(3);
  // it fails (3 s): everything is free again
  await expect(pro).toBeEnabled({ timeout: 15_000 });
  await expect(premium).toBeEnabled();
});
