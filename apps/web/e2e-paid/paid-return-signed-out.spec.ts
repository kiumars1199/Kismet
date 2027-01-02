// Back from checkout in a browser that isn't signed in (an app's built-in browser can hand the payment page to Safari). It opened
// "Create your free account… Sign up free to save your settings" for someone who had just paid (Dec 28). Now Log in, with a plain line.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out at /account?checkout=success: Log in says why, and logging in lands on the account", async ({ page }) => {
  await page.goto("/account?checkout=success");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%3Fcheckout%3Dsuccess$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await expect(page.getByTestId("login-paid")).toHaveText("Just finished checkout? Log in to see your plan.");
  await expect(page.getByTestId("signup-wall")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("the plain account page, signed out, is unchanged", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/signup\?next=%2Faccount$/);
  await expect(page.getByTestId("login-paid")).toHaveCount(0);
});
