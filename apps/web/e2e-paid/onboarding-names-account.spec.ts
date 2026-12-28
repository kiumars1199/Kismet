// Onboarding says whose account it is (Dec 27). "Email link" on the log-in page makes a new account for an address it has never seen:
// a returning member with a letter wrong in their email landed in setup, in an empty Free account, with nothing to say why. Step 1 now
// names the address and offers Sign out.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("log in with an email link for a mistyped address: setup names the address, and Sign out leaves it", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `typo-${Date.now()}@example.com`;
  await page.goto("/login");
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
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });

  const line = page.getByTestId("onboarding-account");
  await expect(line).toBeAttached({ timeout: 30_000 });
  const tilesAt = () => page.locator("button[aria-pressed]").first().evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const before = await tilesAt();
  await expect(line).toContainText(`New account for ${email}.`, { timeout: 30_000 });
  expect(await tilesAt(), "the tiles did not move when the address arrived").toBe(before);
  await expect(line).toContainText("Not your address?");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  const out = line.getByRole("button", { name: "Sign out" });
  expect((await out.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // only on the first step
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled({ timeout: 30_000 });
  await page.locator("button[aria-pressed]").first().click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  await expect(line).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(line).toContainText(email);

  await out.click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign up" })).toBeVisible({ timeout: 30_000 });
  expect(((await (await page.request.get("/api/me")).json()) as { user: unknown }).user).toBeNull();
});
