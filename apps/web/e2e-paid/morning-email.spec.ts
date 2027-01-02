// The morning email's switch on Alerts (Dec 25): on every plan, saved, and nothing on the page moves when its state arrives.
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

test("Free: the morning email can be turned on and off on Alerts, and stays that way", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `morning-${Date.now()}@example.com`);
  let hold = 1_500;
  await page.route("**/api/digest/optin", async (r) => { await new Promise((ok) => setTimeout(ok, hold)); await r.continue(); });
  await page.goto("/alerts");
  const row = page.getByTestId("morning-email");
  await expect(row).toBeVisible();
  const before = await row.boundingBox();
  const flip = row.getByRole("switch", { name: "Morning email" });
  await expect(flip).toBeVisible({ timeout: 30_000 });
  expect((await row.boundingBox())!.height).toBe(before!.height);
  await expect(flip).toHaveAttribute("aria-checked", "false");
  hold = 0;
  for (const want of ["true", "false"]) {
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/digest/optin") && r.request().method() === "POST");
    await flip.click();
    await expect(flip).toHaveAttribute("aria-checked", want, { timeout: 700 });
    expect((await saved).status()).toBe(200);
    await page.reload();
    await expect(flip).toBeVisible({ timeout: 30_000 });
    await expect(flip).toHaveAttribute("aria-checked", want);
  }
});
