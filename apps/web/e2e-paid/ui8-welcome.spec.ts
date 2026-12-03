// UI v2 Welcome (/about, signed out): no horizontal overflow at 390, and "Continue with Google" starts the real Google sign-in
// (POST /api/auth/google with the 18+ box ticked and next=/onboarding), never a plain link to /signup.
import { expect, test } from "./fixtures";

test("welcome at 390: no horizontal scroll; Continue with Google posts the OAuth start with the 18+ box", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("See the most likely winners at every payout.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await expect(page.getByRole("link", { name: "Continue with email" })).toHaveAttribute("href", "/signup");
  let body = "";
  await page.route("**/api/auth/google", async (r) => { body = r.request().postData() ?? ""; await r.fulfill({ status: 200, body: "ok" }); });
  const google = page.getByTestId("welcome-google");
  await google.getByRole("button", { name: "Continue with Google" }).click();
  expect(body).toBe("");   // the box is required: nothing is sent until it's ticked
  await google.getByRole("checkbox").check();
  await google.getByRole("button", { name: "Continue with Google" }).click();
  await expect.poll(() => body).toContain("accept=on");
  expect(new URLSearchParams(body).get("next")).toBe("/onboarding");
});
