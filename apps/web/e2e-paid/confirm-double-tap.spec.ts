// The emailed-link page, double tapped (Jan 1). The link's code works once: the second send replaced the first in the browser, found
// the code used, and the person ended on "That link didn't work", signed out, with the link spent. Now one send, and they are signed in.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a double tap on Sign in sends the link once and signs in", async ({ page }) => {
  const email = `twice-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}&as=template`)).json()) as { url: string };
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Finish signing in" })).toBeVisible();
  // hold the send, so the second tap lands while the first is still on its way (a slow connection)
  let sends = 0;
  await page.route("**/auth/callback", async (route) => {
    if (route.request().method() === "POST") { sends++; await new Promise((r) => setTimeout(r, 1_500)); }
    await route.continue();
  });
  const button = page.getByTestId("confirm-sign-in");
  await expect.poll(() => button.evaluate((n) => Object.keys(n).some((k) => k.startsWith("__reactProps$"))), { timeout: 15_000 }).toBe(true);
  await button.dblclick({ noWaitAfter: true });
  await expect(page).toHaveURL(/\/onboarding|\/$/, { timeout: 30_000 });
  expect(sends).toBe(1);
  await expect(page).not.toHaveURL(/error=link/);
  expect(((await (await page.request.get("/api/me")).json()) as { user?: { email?: string } }).user?.email).toBe(email);
});
