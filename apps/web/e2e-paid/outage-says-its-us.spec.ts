// Dec 26: with the account service down, Log in said "Wrong email or password.", and Sign up and "Forgot password?" said to check for an
// email that was never sent. Each form now says it is us, and stays where it is. The stand-in service answers 503 for "+outage" addresses.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const address = (tag: string) => `${tag}-${Date.now()}+outage@example.com`;

test("sign up: says the account wasn't created, and never 'Check your email'", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `outage-up-${Date.now()}` });
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(address("up"));
  await page.locator("input[type=password]").fill("walk password 1");
  await page.getByRole("checkbox").check();
  await expect(async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click({ timeout: 3_000 });
    await expect(page.getByRole("alert").filter({ hasText: "Couldn't create your account just now. It's us, not you. Try again in a minute." })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create account", exact: true })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});

test("log in: says it's us, never 'Wrong email or password'; forgot password and the email link say so too", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `outage-in-${Date.now()}` });
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(address("in"));
  await page.locator("input[type=password]").fill("walk password 1");
  await expect(async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click({ timeout: 3_000 });
    await expect(page.getByRole("alert").filter({ hasText: "Couldn't log you in just now. It's us, not your password. Try again in a minute." })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByText("Wrong email or password.")).toHaveCount(0);
  await expect(page).toHaveURL(/\/login/);

  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't send the reset email just now. It's us, not you. Try again in a minute." })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/we sent a reset link/i)).toHaveCount(0);

  await page.getByRole("tab", { name: "Email link" }).click();
  await page.getByRole("checkbox").check().catch(() => undefined);   // shown only when this browser has not ticked it yet
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't send the link. Try again." })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
});
